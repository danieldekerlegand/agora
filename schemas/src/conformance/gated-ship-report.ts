#!/usr/bin/env node
/**
 * The gated-ship report — what happened to the koine gates agora's own tasklists declared.
 *
 * ## The hole this closes
 *
 * `tasks/chief/completed/55-kcs-observability-rewrite.json` says, verbatim, *"Cross-repo: gated on
 * the ratified koine extension"* and *"When koine ratifies a KCS emitted-telemetry (observability)
 * extension, rewrite `spans.ts`…"*. It then shipped (`mergedToMain: 9ec7350`) an `ObservedSpan`
 * shape and a §5 control-plane vocabulary that koine had not specified and still has not: `grep -i
 * 'telemetry\\|observab'` over `koine/specs/conformance-scenario.md` returns nothing. Three of KCS
 * §5's ratified predicates now read a record agora invented, `studio/` reads the same type across a
 * package boundary, and koine's own gate cites the run evidence by content address — so koine
 * depends on a format koine never wrote. `docs/reference/uncontracted-surfaces.md` §1.1 argues the
 * finding; `docs/reference/koine-adr-kcs-emitted-telemetry.md` is the proposal that closes it.
 *
 * Nothing noticed for weeks, because **a declared gate had nowhere to be checked**. The pin gate
 * beside this file (`koine-pin-drift.ts`) catches a *version* that outran koine. This catches a
 * *clause* that was never written — the same failure one level up.
 *
 * ## What it reports, and what it fails
 *
 * It is REPORTING, not blocking. Shipping ahead of a contract is sometimes the right call under
 * time pressure; doing it **silently** is not. So:
 *
 * - **SHIPPED AHEAD** — the tasklist shipped and the clause it named is still absent from koine.
 *   Printed loudly on every run, red or green, and **exits 0**. This gate does not un-ship
 *   anything; it refuses to let the fact go quiet. The entry must name the proposal that closes
 *   it, because a disclosure with no route back to koine is a shrug with syntax.
 * - **RATIFIED** — the clause is in koine's text today. Printed as a one-line confirmation; the
 *   register's claim is re-checked on every run rather than trusted.
 * - **NOT A SURFACE GATE** — the sentence that matched is a quotation, a retrospective or an
 *   internal gate, not this tasklist shipping against a koine clause. Requires a reason.
 *
 * Four things DO fail (exit 1), and every one of them is a disclosure defect, never a ship:
 *
 * 1. **Undisclosed** — a shipped tasklist declares a koine gate and the register says nothing
 *    about it. This is `55` as it stood, and it is the case the story exists for.
 * 2. **Stale-absent** — an entry claims the clause is missing and koine now has it. The surface
 *    is running against text nobody read; rewrite it and re-verdict the entry `ratified`. Same
 *    disclosure-cannot-outlive-its-gap rule as `DECLARED_LAGS` in `schemas/src/versions.ts` —
 *    but NOT the same close: a lag declaration is deleted, this entry is re-verdicted, because
 *    the tasklist underneath it goes on declaring a gate it went on shipping (see the register).
 * 3. **Stale-present** — an entry claims koine ratified the clause and koine's document does not
 *    contain it. The gate was recorded as held when it was not.
 * 4. **Orphaned** — an entry names a tasklist that no longer declares a gate (or no longer
 *    exists). A register that describes a corpus it has stopped matching is not a register.
 *
 * ## How a gate is detected
 *
 * Two signals, over every tasklist in `tasks/chief/` and `tasks/chief/completed/`:
 *
 * - **structural** — a `dependsOn` entry matching `koine:<tasklist>`, at any depth;
 * - **prose** — a sentence that both names koine and states a gate (`gated on`, `blocked on`,
 *   `do not start until`, `unpark…`, `when koine ratifies/folds/lands/…`). `55` declared both;
 *   a tasklist that declares only the second must not slip through, which is why prose counts.
 *
 * A tasklist counts as SHIPPED when it carries `mergedToMain`, or when every one of its stories
 * reads `passes: true`. An unshipped declaration is listed for information and needs no entry —
 * a gate you are still waiting on is the system working.
 *
 * ## Offline and cheap
 *
 * Node builtins only. koine is read from the sibling checkout the pin gate already resolves
 * (`findKoineSpecsDir`, re-rooted so `decisions/` is reachable too — koine:40's gate landed as
 * ADR-0008, not as a spec clause). Nothing is fetched. With no koine reachable it prints a loud
 * SKIPPED notice and exits 0, exactly like the pin gate: a build with no way to satisfy the check
 * must not be failed by it, and must not be told it passed either.
 *
 * Runnable as a CLI (exit 0 = every entry stands, or skipped; 1 = a disclosure defect; 2 = usage):
 *
 *   node schemas/src/conformance/gated-ship-report.ts [--koine <dir>] [--tasks <dir>]
 *
 * Wired as `npm run -w @agora/schemas check:gated-ships` and as the `check-gated-ships` make
 * target, a prerequisite of `check-schemas` and a step of `check`. The vitest beside this file
 * runs the same audit under `check-ts`, so `make check` enforces it whether or not the step is
 * reached.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { findKoineSpecsDir } from './koine-pin-drift.ts';

const HERE = dirname(fileURLToPath(import.meta.url)); // schemas/src/conformance

/** What the register says became of a declared gate. Three verdicts, one per entry. */
export type GateVerdict = 'ratified' | 'shipped-ahead' | 'not-a-surface-gate';

/**
 * One tasklist's declared koine gate, as the register accounts for it.
 *
 * `doc` + `clause` are the checkable half: the koine document that must carry the clause, and the
 * phrases that appear in it **iff** the clause landed. Both are null for `not-a-surface-gate`,
 * which asserts nothing about koine and so must not pretend to check anything.
 */
export interface GateDeclaration {
  /** The tasklist's file stem, e.g. `55-kcs-observability-rewrite`. */
  tasklist: string;
  /** What it said it was gated on, in its own words. */
  declared: string;
  /** koine-root-relative document that would carry the clause — null for `not-a-surface-gate`. */
  doc: string | null;
  /** Phrases present in `doc` iff the clause landed; any one match counts. */
  clause: string[];
  verdict: GateVerdict;
  /** Why this verdict — and for `shipped-ahead`, what shipped without the clause. */
  note: string;
  /** Where the contract half is being pursued. REQUIRED for `shipped-ahead`. */
  proposal?: string;
}

/**
 * The register. One entry per shipped tasklist that declared a koine gate — no more, no fewer,
 * both directions enforced (an undisclosed gate fails, an orphaned entry fails).
 *
 * Adding an entry is a claim, re-checked on every run against koine's own text. **Re-verdicting**
 * one is how a closed gate leaves: when koine folds a `shipped-ahead` clause, the run goes red
 * until the surface is rewritten against the ratified text and the entry becomes `ratified`,
 * carrying the koine version the fold was read at and the change that rewrote the surface.
 *
 * Deleting it is NOT the close, and that is checkable rather than a matter of taste: the tasklist
 * is retired, its document still declares the gate, and it still shipped — so with no entry the
 * very next run fails it as **undisclosed** instead. Deletion belongs to the other case only, an
 * entry whose tasklist stopped declaring a gate, which `orphaned` already fails on. This is the
 * same maintenance rule `docs/reference/uncontracted-surfaces.md` states for its own register:
 * the entry stays and gains the clause that closed it; it is deleted only when the surface is.
 */
export const GATE_DECLARATIONS: GateDeclaration[] = [
  {
    tasklist: '30-translation-otio',
    declared: 'GATED ON koine:10-kmi-adopt-otio — the KMI OTIO spec change must be merged first.',
    doc: 'specs/media-interchange.md',
    clause: ['OpenTimelineIO', 'OTIO'],
    verdict: 'ratified',
    note:
      "koine made OTIO KMI's canonical timeline (ADR-0005, folded into media-interchange.md) " +
      'before the translation engine read or wrote it. The gate held.',
  },
  {
    tasklist: '40-fabric-data-plane-bridges',
    declared:
      'Each service consumes/produces a RATIFIED koine contract (dependsOn koine:40-fabric-' +
      'producer-contracts).',
    doc: 'decisions/ADR-0008-fabric-producer-adapter.md',
    clause: ['fabric producer', 'thin adapter'],
    verdict: 'ratified',
    note:
      "koine:40 landed as a DECISION rather than a spec clause — ADR-0008 — which is why this " +
      "entry's document is under decisions/ and not specs/. The bridges implement ratified KGP/" +
      'KFT/KINP text that already existed.',
  },
  {
    tasklist: '55-kcs-observability-rewrite',
    declared:
      'Cross-repo: gated on the ratified koine extension. "When koine ratifies a KCS emitted-' +
      'telemetry (observability) extension, rewrite `spans.ts` and the §5 control-plane assertion ' +
      'vocabulary against it."',
    doc: 'specs/conformance-scenario.md',
    clause: ['emitted telemetry', 'emitted-telemetry', 'observability', 'observed span', 'ObservedSpan'],
    verdict: 'ratified',
    note:
      'CLOSED, and closed the way this register says a gate closes: the surface was rewritten ' +
      'against the ratified text and this entry was RE-VERDICTED rather than deleted. What it ' +
      'shipped ahead (mergedToMain 9ec7350) was `console/src/kcs/spans.ts`’s thirteen-field ' +
      '`ObservedSpan`, a two-carrier recognition rule and the three KCS §5 predicates that read ' +
      'it — a format koine had never written, which koine’s own gate then cited by content ' +
      'address. The proposal that carried it back, ' +
      '`docs/reference/koine-adr-kcs-emitted-telemetry.md`, was ratified as **KCS 0.4.0 §9 (the ' +
      'exchange record) and §5.1 (evidence precedence)**, read at koine `bcc9c48` (2026-09-12). ' +
      'The surface now reads koine’s fields and no others: `spans.ts` is gone, replaced by ' +
      '`console/src/kcs/exchange.ts` (§9’s `kind` discriminator, KCB §7.1’s `{ name, version }` ' +
      'pair, `callee`/`refs`, the closed four-token `status`, §9c’s denominated amounts, §9e’s ' +
      '`tier` as the provenance trust tier alone) and `console/src/kcs/evidence.ts` (§5.1’s ' +
      'binding-on-facts, observation-outranks-record ordering, report-a-disagreement rule and ' +
      'the no-evidence fail). Two things the rewrite CORRECTED rather than renamed: the old ' +
      'reader read a record FIRST and fell back to the runner’s own outcome, which §5.1(a) ' +
      'forbids; and this tree’s own sample emitters carried KCB price tiers and ladder rungs in ' +
      '`tier`, which §9(e) makes a non-conformant record. The pin advanced to 0.4.0 in the same ' +
      'change and its `DECLARED_LAGS` entry was deleted. Still argued, as history, in ' +
      'docs/reference/uncontracted-surfaces.md §1.1.',
  },
  {
    tasklist: '56-kmi-media-map-complete-predicate',
    declared: "Cross-repo: gated on koine's KMI delta-I media map.",
    doc: 'specs/media-interchange.md',
    clause: ['media map', 'media_map'],
    verdict: 'ratified',
    note:
      'KMI §4.3 delta I specifies the asset-id ↔ resolved-path media map; the console’s ' +
      '`media_map_complete` predicate reads exactly that. (The predicate’s NAME is separate ' +
      'uncontracted ground — KCS §5 does not list it. That is DR-10, tracked in ' +
      'docs/reference/uncontracted-surfaces.md, not by this row.)',
  },
  {
    tasklist: '72-kcb-extension-uri-migration',
    declared: 'Parked: "Unpark and run when koine:75 lands" (koine:75-w3id-namespace-migration).',
    doc: 'specs/capability-bus.md',
    clause: ['w3id.org/koine/kcb/manifest'],
    verdict: 'ratified',
    note:
      'The one that shows the rule working: agora stayed parked until koine’s w3id extension ' +
      'URI was normative text, then migrated the six pins to it.',
  },
  {
    tasklist: '80-autonomy-posture-enforcement',
    declared:
      'PARKED, dependsOn koine:71-autonomy-posture-clause. "Do not start this before koine/71 is ' +
      'answered. If that ADR says posture is NOT a contract, retire this against it."',
    doc: 'specs/capability-bus.md',
    clause: [
      'Autonomy posture across an ownership boundary',
      'monotone-restrictive',
      'effect class',
    ],
    verdict: 'ratified',
    note:
      'The rule working a second time, after 72. koine:71 was answered — ADR-0013, *"autonomy ' +
      'posture IS a koine clause, the boundary half only"* — and the clause was then WRITTEN, as ' +
      'normative KCB 0.4.8 §4.3: §4.3a’s `effect` class on a capability (absent reading ' +
      '`unknown`, never harmless), §4.3b’s posture as a set of admitted classes with no rung ' +
      'names and no total order, §4.3c’s monotone-restrictive intersection, §4.3d’s ' +
      'floor, §4.3e’s chain rule and §4.3h’s refusal shape over KFT §8.1. agora ' +
      'implements that text by reference and re-specifies none of it: `trainer/`’s ' +
      '`posture.py` is the §4.3 vocabulary, `manifest.py` declares the `finetune` class, and the ' +
      'only coinage is a transport spelling for the operand (`X-Agora-Posture`), which KCB leaves ' +
      'to the implementer exactly as it leaves the §7 ceiling’s.',
  },
  {
    tasklist: '84-kgp-projection-reader-and-roundtrip',
    declared:
      'Authored 2026-08-28 from the koine marker `87-kgp-projection-reader-and-roundtrip`, which ' +
      "was parked with the instruction 'unpark only to author the agora-side tasklist from it'.",
    doc: 'specs/grounding-pack.md',
    clause: ['round-trip losslessly', 'kgp:claimId'],
    verdict: 'ratified',
    note:
      'The sentence names koine, but what it describes is authorship, not a wait: KGP §4.1 was ' +
      'already normative when this tasklist was written, and the tasklist implements it rather ' +
      'than anticipating it. §4.1 fixes the RDF-star / PROV / JSON-LD mapping, requires it to ' +
      '“round-trip losslessly” back to the canonical pack, requires a consumer to re-derive the ' +
      'claim id per §3 from the `kgp:claimId` annotation, and requires an arity > 2 relation to ' +
      'be reified or omitted **with a report**. `knowledge/src/projection.ts`’s reader closes ' +
      'exactly those obligations (G2/G3/G4), and koine’s own `87` depends on the evidence this ' +
      'produced — the citation runs agora → koine, so nothing here shipped ahead of a clause.',
  },
  {
    tasklist: '82-take-the-span-vocabulary-back-to-koine',
    declared: 'Quotes 55: "gated on a koine clause that does not exist".',
    doc: null,
    clause: [],
    verdict: 'not-a-surface-gate',
    note:
      'This tasklist is the FINDING, not a surface. Its sentences match because they quote 55; it ' +
      'ships no vocabulary of its own — US-1 is a register, US-2 a proposal for koine, US-3 ' +
      'this check. The gate it names is 55’s row above.',
  },
];

/** A tasklist as this check reads it — the raw document plus where it came from. */
export interface Tasklist {
  /** File stem, e.g. `55-kcs-observability-rewrite`. */
  id: string;
  /** Repo-relative path, for messages. */
  file: string;
  document: unknown;
}

/** A tasklist that declares a gate on koine, and whether it shipped. */
export interface DetectedGate {
  id: string;
  file: string;
  shipped: boolean;
  /** The merge commit, when the tasklist was retired with one. */
  mergedToMain: string | null;
  /** `koine:<tasklist>` dependencies, at any depth. */
  dependsOn: string[];
  /** Sentences that state a gate and name koine, verbatim. */
  quotes: string[];
}

/** One line of the report: a finding, its verdict, and the message that explains it. */
export interface GateFinding {
  tasklist: string;
  kind: 'ratified' | 'shipped-ahead' | 'not-a-surface-gate' | 'undisclosed' | 'stale' | 'orphaned';
  message: string;
}

/** What one audit run saw. `failures` is what makes the CLI exit 1; the rest is the report. */
export interface GateAudit {
  failures: GateFinding[];
  reported: GateFinding[];
  ratified: GateFinding[];
  excluded: GateFinding[];
  /** Declared but not shipped yet — listed for information, no entry required. */
  waiting: DetectedGate[];
}

/**
 * A sentence declaring a gate. Deliberately narrow: it must state a gate AND name koine in the
 * same breath. `10-litellm-leaf-gateway`'s "GATED ON US-1" (an internal story gate) and
 * `70-spec-pin-repin-and-drift-gate`'s "when koine is not checked out" (a skip condition) are
 * both real sentences in this corpus that must NOT match.
 */
const GATE_VERB =
  /(?:gated on|blocked on|do not start until|park(?:ed)?\s+until|unpark\w*|awaiting|pending)/i;
/**
 * The other shape a gate takes: naming the koine event that unblocks it. The window forbids `,:;`
 * as well as sentence enders, so the match cannot cross a clause boundary — without that,
 * `70-spec-pin-repin-and-drift-gate`'s "what agora does **when koine**'s spec is at candidate: pin
 * forward, hold at the last **ratified** version" reads as a gate, and it is a policy statement.
 */
const KOINE_EVENT =
  /\b(?:when|once|after|until)\s+koine(?:'s)?\b[^.!?\n,:;]{0,40}?\b(?:ratifies|ratified|folds|folded|lands|landed|merges|merged|specifies|specified|publishes|published)\b/i;

/** Sentence-ish spans: markdown prose in these tasklists is not reliably newline-delimited. */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Every string in a JSON document, at any depth. */
function strings(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) for (const child of node) strings(child, out);
  else if (node !== null && typeof node === 'object')
    for (const child of Object.values(node)) strings(child, out);
  return out;
}

/** Every `dependsOn` entry in a JSON document, at any depth. */
function dependsOnEntries(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const child of node) dependsOnEntries(child, out);
  } else if (node !== null && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'dependsOn' && Array.isArray(value))
        for (const dep of value) if (typeof dep === 'string') out.push(dep);
      dependsOnEntries(value, out);
    }
  }
  return out;
}

/** A tasklist ships when it was merged, or when every story it lists reads `passes: true`. */
export function hasShipped(document: unknown): boolean {
  const doc = document as { mergedToMain?: unknown; userStories?: unknown };
  if (typeof doc.mergedToMain === 'string' && doc.mergedToMain.trim() !== '') return true;
  const stories = doc.userStories;
  if (!Array.isArray(stories) || stories.length === 0) return false;
  return stories.every((s) => (s as { passes?: unknown }).passes === true);
}

/**
 * The gate a tasklist declares, or null when it declares none. Pure over the parsed document, so
 * the detector can be run against `55`'s own committed JSON in a test — the fixture the story
 * asked for.
 */
export function detectKoineGate(tasklist: Tasklist): DetectedGate | null {
  const dependsOn = dependsOnEntries(tasklist.document).filter((d) => /^koine:/i.test(d));
  const quotes: string[] = [];
  for (const text of strings(tasklist.document)) {
    for (const sentence of sentences(text)) {
      const isGate =
        (GATE_VERB.test(sentence) && /\bkoine\b/i.test(sentence)) || KOINE_EVENT.test(sentence);
      if (isGate && !quotes.includes(sentence)) quotes.push(sentence);
    }
  }
  if (dependsOn.length === 0 && quotes.length === 0) return null;
  const doc = tasklist.document as { mergedToMain?: unknown };
  return {
    id: tasklist.id,
    file: tasklist.file,
    shipped: hasShipped(tasklist.document),
    mergedToMain: typeof doc.mergedToMain === 'string' ? doc.mergedToMain : null,
    dependsOn,
    quotes,
  };
}

/** Reads `tasks/chief/*.json` and `tasks/chief/completed/*.json`. Returns [] for a missing dir. */
export function collectTasklists(tasksDir: string): Tasklist[] {
  const out: Tasklist[] = [];
  for (const dir of [tasksDir, join(tasksDir, 'completed')]) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      if (!name.endsWith('.json')) continue;
      const path = join(dir, name);
      let document: unknown;
      try {
        document = JSON.parse(readFileSync(path, 'utf8'));
      } catch {
        continue; // not a tasklist this check can read; the tasklist gates own that failure
      }
      out.push({
        id: basename(name, '.json'),
        file: `tasks/chief/${dir === tasksDir ? '' : 'completed/'}${name}`,
        document,
      });
    }
  }
  return out;
}

/** How a clause is looked for: case-insensitive substring, any one phrase matching counts. */
function clausePresent(text: string, clause: string[]): boolean {
  const hay = text.toLowerCase();
  return clause.some((phrase) => hay.includes(phrase.toLowerCase()));
}

/**
 * The audit. Pure over both sides — the register and a document reader — so every branch is
 * provable in a test, including the ones that must never silently pass.
 *
 * `readDoc` returns the koine document's text, or null when it does not exist (which is itself a
 * finding: a clause cannot be in a document koine does not have).
 */
export function auditGates(
  gates: DetectedGate[],
  readDoc: (koineRelativePath: string) => string | null,
  register: GateDeclaration[] = GATE_DECLARATIONS,
): GateAudit {
  const failures: GateFinding[] = [];
  const reported: GateFinding[] = [];
  const ratified: GateFinding[] = [];
  const excluded: GateFinding[] = [];
  const waiting: DetectedGate[] = [];

  const byTasklist = new Map(register.map((entry) => [entry.tasklist, entry]));

  for (const gate of gates) {
    const entry = byTasklist.get(gate.id);
    if (entry === undefined) {
      // A gate still being waited on needs no disclosure — that is the system working.
      if (!gate.shipped) {
        waiting.push(gate);
        continue;
      }
      const how =
        gate.dependsOn.length > 0
          ? `dependsOn ${gate.dependsOn.join(', ')}`
          : `"${gate.quotes[0] ?? ''}"`;
      failures.push({
        tasklist: gate.id,
        kind: 'undisclosed',
        message:
          `${gate.id}: SHIPPED${gate.mergedToMain === null ? '' : ` (${gate.mergedToMain})`} ` +
          `declaring a koine gate — ${how} — and GATE_DECLARATIONS says nothing about it. Add an ` +
          'entry in schemas/src/conformance/gated-ship-report.ts naming the koine document and ' +
          'the clause, with one of: ratified (koine has it), shipped-ahead (it does not, plus ' +
          'the proposal that closes it), not-a-surface-gate (the sentence is not this tasklist ' +
          `shipping against koine). Detected in ${gate.file}`,
      });
      continue;
    }
    if (entry.verdict === 'not-a-surface-gate') {
      if (entry.doc !== null || entry.clause.length > 0) {
        failures.push({
          tasklist: gate.id,
          kind: 'stale',
          message:
            `${gate.id}: a not-a-surface-gate entry names a koine document (${String(entry.doc)}) ` +
            'or a clause — it asserts nothing about koine, so it must check nothing. Clear both, ' +
            'or give it the verdict its claim deserves',
        });
        continue;
      }
      excluded.push({
        tasklist: gate.id,
        kind: 'not-a-surface-gate',
        message: `${gate.id}: NOT A SURFACE GATE — ${entry.note}`,
      });
      continue;
    }

    const docPath = entry.doc;
    if (docPath === null || entry.clause.length === 0) {
      failures.push({
        tasklist: gate.id,
        kind: 'stale',
        message:
          `${gate.id}: a ${entry.verdict} entry must name the koine document AND at least one ` +
          'clause phrase — that pair is the whole of what this gate re-checks',
      });
      continue;
    }
    const text = readDoc(docPath);
    const present = text !== null && clausePresent(text, entry.clause);

    if (entry.verdict === 'ratified') {
      if (present) {
        ratified.push({
          tasklist: gate.id,
          kind: 'ratified',
          message: `${gate.id}: RATIFIED — koine/${docPath} carries the clause. ${entry.note}`,
        });
        continue;
      }
      failures.push({
        tasklist: gate.id,
        kind: 'stale',
        message:
          `${gate.id}: the register says koine ratified this gate, but koine/${docPath} ` +
          `${text === null ? 'does not exist' : `contains none of: ${entry.clause.join(', ')}`}` +
          ' — the gate was recorded as held when it was not. Re-read koine and correct the entry ' +
          '(a clause that moved documents is an edit here; a clause that never landed is a ' +
          'shipped-ahead)',
      });
      continue;
    }

    // shipped-ahead
    if (present) {
      failures.push({
        tasklist: gate.id,
        kind: 'stale',
        message:
          `${gate.id}: koine FOLDED this clause — koine/${docPath} now carries ` +
          `${entry.clause.join(' / ')}, and the register still says it is absent. Rewrite the ` +
          "surface against the ratified text, then re-verdict this entry `ratified` with a note " +
          'naming the koine version the fold was read at and the change that rewrote the ' +
          'surface: a disclosure that outlives its gap reads as a gap nobody re-checked. Do NOT ' +
          'delete it — this tasklist still declares a gate and still shipped, so an absent entry ' +
          'fails again as undisclosed. Deleting is for an entry whose tasklist stopped declaring ' +
          'a gate, which is what `orphaned` already covers',
      });
      continue;
    }
    if (entry.proposal === undefined || entry.proposal.trim() === '') {
      failures.push({
        tasklist: gate.id,
        kind: 'stale',
        message:
          `${gate.id}: a shipped-ahead entry must name the proposal that takes the surface back ` +
          'to koine. A disclosure with no route back is a shrug with syntax',
      });
      continue;
    }
    reported.push({
      tasklist: gate.id,
      kind: 'shipped-ahead',
      message:
        `${gate.id}: SHIPPED AHEAD of koine${gate.mergedToMain === null ? '' : ` (${gate.mergedToMain})`} ` +
        `— it declared: ${entry.declared} koine/${docPath} still contains none of: ` +
        `${entry.clause.join(', ')}. ${entry.note} Proposal: ${entry.proposal}`,
    });
  }

  const detected = new Set(gates.map((g) => g.id));
  for (const entry of register) {
    if (detected.has(entry.tasklist)) continue;
    failures.push({
      tasklist: entry.tasklist,
      kind: 'orphaned',
      message:
        `${entry.tasklist}: GATE_DECLARATIONS has an entry for a tasklist that declares no koine ` +
        'gate (or no longer exists under tasks/chief/). Delete the entry, or restore the tasklist',
    });
  }

  return { failures, reported, ratified, excluded, waiting };
}

/** The notice the SKIPPED mode prints — explicit about what was NOT checked, and how to check it. */
export const SKIP_NOTICE: string = [
  '='.repeat(78),
  'gated-ship report: SKIPPED — no koine sibling checkout found.',
  "  agora's declared koine gates (GATE_DECLARATIONS in this file) were NOT re-checked against",
  '  koine’s own documents, so this run proves nothing about them. It is not a failure',
  '  either: a checkout with no koine beside it has no way to satisfy the check (ADR-0001 makes',
  '  koine a sibling, not a dependency).',
  '  To enforce it: clone koine next to agora (../koine) and re-run `make check-gated-ships`.',
  '='.repeat(78),
].join('\n');

/** The same notice for the other missing half: a worktree with no `tasks/chief/` (repo:<sub>). */
export const NO_TASKS_NOTICE: string = [
  '='.repeat(78),
  'gated-ship report: SKIPPED — no tasks/chief/ in this working tree.',
  '  There is no tasklist corpus to read, so no declared gate could be found. A submodule',
  '  worktree is the normal case; run this from the agora checkout to enforce it.',
  '='.repeat(78),
].join('\n');

/** Reads a koine-root-relative document, or null when it does not exist. */
export function koineDocReader(koineRoot: string): (relativePath: string) => string | null {
  return (relativePath) => {
    const path = join(koineRoot, relativePath);
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  };
}

/**
 * The CLI. Returns the exit code rather than calling `process.exit`, so a test can assert it —
 * the convention `validate.ts` established and `koine-pin-drift.ts` follows. Both directories are
 * injectable for the same reason: the SKIPPED paths must be provable on a host that has koine and
 * a tasklist corpus, or the branches that must never silently pass would never be exercised.
 */
export function main(
  argv: string[],
  resolveKoineRoot: () => string | null = () => {
    const specs = findKoineSpecsDir();
    return specs === null ? null : dirname(specs);
  },
  resolveTasksDir: () => string = () => resolve(HERE, '..', '..', '..', 'tasks', 'chief'),
): number {
  const usage =
    'usage: node schemas/src/conformance/gated-ship-report.ts [--koine <dir>] [--tasks <dir>]';
  const args = argv.slice(2);
  let koineRoot: string | null = null;
  let tasksDir: string | null = null;
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i];
    const value = args[i + 1];
    if (value === undefined || (flag !== '--koine' && flag !== '--tasks')) {
      console.error(usage);
      return 2;
    }
    if (!existsSync(value)) {
      console.error(`${flag} ${value}: no such directory`);
      return 2;
    }
    if (flag === '--koine') koineRoot = value;
    else tasksDir = value;
  }
  koineRoot ??= resolveKoineRoot();
  tasksDir ??= resolveTasksDir();

  if (!existsSync(tasksDir)) {
    console.error(NO_TASKS_NOTICE);
    return 0;
  }
  if (koineRoot === null) {
    console.error(SKIP_NOTICE);
    return 0;
  }

  const gates = collectTasklists(tasksDir)
    .map(detectKoineGate)
    .filter((g): g is DetectedGate => g !== null);
  const audit = auditGates(gates, koineDocReader(koineRoot));
  const shipped = gates.filter((g) => g.shipped).length;

  // Printed on BOTH paths and before the verdict: a surface that shipped ahead of its contract is
  // a debt you stop seeing the moment you only print it on the red run.
  if (audit.reported.length > 0) {
    console.error(
      `gated-ship report: ${audit.reported.length} shipped surface` +
        `${audit.reported.length === 1 ? '' : 's'} AHEAD of the koine clause it declared:\n  ` +
        audit.reported.map((f) => f.message).join('\n  '),
    );
  }
  for (const line of [...audit.ratified, ...audit.excluded])
    console.log(`  ${line.message}`);
  for (const gate of audit.waiting)
    console.log(
      `  ${gate.id}: WAITING — declares a koine gate (${gate.dependsOn.join(', ') || 'in prose'}) ` +
        'and has not shipped. No disclosure needed yet.',
    );

  if (audit.failures.length > 0) {
    console.error(
      `gated-ship report: ENFORCED (${koineRoot}) — ${audit.failures.length} declared gate` +
        `${audit.failures.length === 1 ? '' : 's'} ${audit.failures.length === 1 ? 'is' : 'are'} ` +
        `undisclosed or misdescribed:\n  ${audit.failures.map((f) => f.message).join('\n  ')}`,
    );
    return 1;
  }
  console.log(
    `gated-ship report: ENFORCED (${koineRoot}) — ${shipped} shipped tasklist` +
      `${shipped === 1 ? '' : 's'} declared a koine gate; all accounted for ` +
      `(${audit.ratified.length} ratified, ${audit.reported.length} shipped ahead, ` +
      `${audit.excluded.length} not a surface gate, ${audit.waiting.length} still waiting).`,
  );
  return 0;
}

// When run directly, exit with the CLI's code; when imported, do nothing but export the pieces.
// Same ESM main-module idiom as `koine-pin-drift.ts` and `validate.ts`.
const argv1 = process.argv[1];
if (argv1 !== undefined && import.meta.url === pathToFileURL(argv1).href) {
  process.exit(main(process.argv));
}
