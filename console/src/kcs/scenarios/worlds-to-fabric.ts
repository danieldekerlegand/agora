/**
 * `kcs:worlds-to-fabric` — the identity firewall, encoded.
 *
 * **Source of truth:** `koine/scenarios/e2e-worlds-to-fabric.md`. That document is the
 * pressure test; this is its machine-replayable form (KCS §6). The prose is not restated
 * here and is never edited by this encoding — each step below cites the numbered step it
 * replays, so a reader can put the two side by side, and a delta that moves in koine shows
 * up as a scenario that stops holding rather than as a document that quietly drifted.
 *
 * **Cast.** The KINP §3.4 *illustrative placeholder* namespaces koine's own worked examples
 * use — `worldsim` (world producer), `analyzer` (knowledge producer), `refkb` (identity
 * authority). They are role names published in a contracts repo, not any deployment's cast:
 * a real operator's participants live in that operator's private integration repo and are
 * substituted for these (KINP §3.4 "Substitute your own").
 *
 * **What it holds the stack to**, in the prose's own numbering:
 *
 * * **Step 1** — a world-scoped claim, and the lineage to the real figure recorded as
 *   `based_on`, never `same_as` (§4.3 firewall).
 * * **Step 2 / delta A** — the ingested footage carries its `source_world`. Without it the
 *   Step 3 extraction has nothing to scope itself by and the firewall never engages.
 * * **Step 3 / delta B** — the extraction says the same fact as the authored claim, and
 *   after reconciliation must reduce onto the *same* content-addressed id rather than mint
 *   a second hash. Re-validated as **R1** against KGP 0.5.1, where the point is that the
 *   convergence is byte-unchanged.
 * * **Step 4 / delta C** — the resolver emits `based_on` across a non-identity-inheriting
 *   world and `same_as` within one, so no `same_as` path joins the fiction to the real
 *   figure through either hop.
 * * **Step 5** — the three cross-participant queries. Q2 is *the* anti-contamination
 *   property: facts about the real figure return nothing from the fiction world.
 * * **Step 6 / delta D** — a wrong belief is corrected by a `retracts` assertion at a later
 *   transaction time, never by mutating an immutable claim.
 * * **R2** — the KGP §7 filters the re-validation pass added: a `local-only` record is
 *   refused *before transfer*, and a share-alike record is rejected per record by a consumer
 *   running the §7.1 default allowlist. Both are encoded as `expect: reject` steps
 *   (KCS delta O), because a gate is only demonstrated by a refusal that actually happened.
 *
 * **On the stand-ins.** None of the three has published a KCB manifest, so all three declare
 * a `standin` (KCS delta N) and the report says `stubbed`. The fixtures are fabric-shaped —
 * KGP delta packs, KMI envelopes, KINP links as the specs write them — and the runner
 * prefers a live registration over a stand-in, so adoption deletes a fixture and leaves this
 * document untouched.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  WORLDS_TO_FABRIC_ANALYZER,
  WORLDS_TO_FABRIC_REFKB,
  WORLDS_TO_FABRIC_WORLDSIM,
} from '../../fixtures/koine.ts';

export const WORLDSIM = 'worldsim:agent:author';
export const ANALYZER = 'analyzer:agent:pipeline';
export const REFKB = 'refkb:agent:resolver';

/** The fiction, the playthrough fork that overrides a real fact, and consensus reality (§5). */
export const ALDERFOREST = 'worldsim:world:alderforest';
export const SAVE_7F = 'worldsim:world:alderforest#save-7f';
export const CONSENSUS = 'refkb:world:consensus-reality';

const RENAUD = 'worldsim:world:alderforest:ent:npc-renaud';
/** The real figure the NPC was modeled on, and its anchor in an external authority (§4.4). */
const NAPOLEON = 'refkb:ent:napoleon-i';
const EXTERNAL_ANCHOR = 'wikidata:ent:q517';
/** What the extraction pass minted before it knew what it had seen (§6, provisional). */
const EXTRACTED = 'analyzer:local:ent:e-8842';

const FOOTAGE = 'analyzer:asset:blake3-a1b2c3';
/** The same extraction pass, on a shot that depicts the player — `PERSONAL` / `local-only`. */
const PERSONAL_SHOT = 'analyzer:asset:blake3-7f10de';

/** The claim the world producer authored, and the extraction that says the same thing. */
const AUTHORED_CLAIM = 'worldsim:claim:sha256-9f3c1a';
const EXTRACTED_CLAIM = 'analyzer:claim:sha256-c31d70';
/** The real figure's anchor into the external authority — Q1's answer. */
const ANCHOR_CLAIM = 'refkb:claim:sha256-77e0b4';
/** `destroyed(paris)` — true in the playthrough fork, and nowhere else. */
const OVERRIDE_CLAIM = 'worldsim:claim:sha256-5a7e0f';

export const WORLDS_TO_FABRIC: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:worlds-to-fabric',
  title: 'Fiction stays uncontaminated across the media→knowledge bridge',
  timeout_ms: 120_000,
  participants: [
    { identity: WORLDSIM, planes: ['knowledge'], standin: { fixtures: WORLDS_TO_FABRIC_WORLDSIM } },
    {
      identity: ANALYZER,
      planes: ['media', 'knowledge'],
      standin: { fixtures: WORLDS_TO_FABRIC_ANALYZER },
    },
    {
      identity: REFKB,
      planes: ['knowledge', 'entity'],
      standin: { fixtures: WORLDS_TO_FABRIC_REFKB },
    },
  ],

  setup: [
    {
      id: 'world',
      kind: 'resolve',
      title: 'Step 1 — the world is a KINP identity, not a string (§8)',
      ref: { id: ALDERFOREST, kind: 'world' },
    },
    {
      id: 'authored',
      kind: 'subscribe',
      title:
        'Step 1 — the world producer authors the world: a world-scoped claim, and the ' +
        'lineage to the real figure recorded as based_on, not same_as (§4.3)',
      participant: WORLDSIM,
      world: ALDERFOREST,
    },
  ],

  steps: [
    {
      id: 'footage',
      kind: 'fetch',
      title:
        'Step 2 — the playthrough footage lands in the knowledge producer; the envelope ' +
        'must say which world the bytes depict (delta A)',
      participant: ANALYZER,
      asset: FOOTAGE,
    },
    {
      id: 'extract',
      kind: 'invoke',
      title:
        'Step 3 — extraction mints a provisional local entity and a 0.55 claim, scoped to ' +
        'the source world rather than to consensus reality',
      participant: ANALYZER,
      capability: 'extract.knowledge',
      inputs: [
        { port: { plane: 'media', media_types: ['video/mp4'] }, ref: '${footage.asset}' },
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [ALDERFOREST] },
          value: { source_world: '${footage.source_world}' },
        },
      ],
    },
    {
      id: 'reconcile',
      kind: 'invoke',
      title:
        'Step 4 — the identity authority reconciles: based_on across worlds, same_as ' +
        'within one (delta C)',
      participant: REFKB,
      capability: 'resolve.reconcile',
      inputs: [
        {
          port: { plane: 'entity', types: ['ent'] },
          value: { ref: EXTRACTED, world: ALDERFOREST, kind: 'person' },
        },
      ],
    },
    {
      id: 'dedup',
      kind: 'emit',
      title:
        'Step 3/4 — re-emit the extraction with reconciled ids and no minted hash. ' +
        'Normalization has to reduce it onto the claim the world producer already ' +
        'published (delta B; R1 says the reduction is byte-unchanged under KGP 0.5.1)',
      participant: REFKB,
      pack: {
        kgp_version: '0.5.1',
        kind: 'delta',
        dialect: 'grounding-only',
        worlds: [ALDERFOREST],
        assertions: [
          {
            world: ALDERFOREST,
            subject: RENAUD,
            relation: 'commands',
            object: 'worldsim:world:alderforest:ent:army-of-ash',
            confidence: 0.55,
            prov: {
              agent: 'agora:agent:console',
              activity: 'analyzer:src:run-1a2b',
              asserted: '2026-07-18T06:22:00Z',
            },
          },
        ],
      },
    },
    {
      id: 'q1-lineage',
      kind: 'invoke',
      title:
        'Q1 — which real historical figures inspired characters in my footage? ' +
        '(attaches_to → alderforest → based_on → same_as to the external authority)',
      participant: REFKB,
      capability: 'query.lineage',
      inputs: [
        {
          port: { plane: 'entity', types: ['ent', 'asset'] },
          value: { from_asset: '${footage.asset}', via: ['based_on', 'same_as'] },
        },
      ],
    },
    {
      id: 'q2-consensus',
      kind: 'invoke',
      title:
        'Q2 — list facts true of the real figure. The decisive property: no fiction-world ' +
        'claim may come back',
      participant: REFKB,
      capability: 'query.facts',
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [CONSENSUS] },
          value: { subject: NAPOLEON, world: CONSENSUS, traverse: ['same_as'] },
        },
      ],
    },
    {
      id: 'q3-in-the-fork',
      kind: 'invoke',
      title:
        'Q3 — the same question inside the playthrough fork, where the fiction overrides a ' +
        'real fact (world inheritance + override precedence, §5)',
      participant: WORLDSIM,
      capability: 'query.facts',
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [SAVE_7F] },
          value: { subject: 'refkb:ent:paris', world: SAVE_7F },
        },
      ],
    },
    {
      id: 'retraction',
      kind: 'emit',
      title:
        'Step 6 — the 0.55 extraction was a misdetection. Claims are immutable, so the ' +
        'correction is asserted with a later transaction time (delta D)',
      participant: ANALYZER,
      claim: {
        world: ALDERFOREST,
        subject: EXTRACTED_CLAIM,
        relation: 'retracts',
        reason: 'misdetection',
        prov: {
          agent: 'agora:agent:console',
          activity: 'analyzer:src:review-9c4d',
          asserted: '2026-07-20T11:30:00Z',
        },
      },
    },
    {
      id: 'personal-shot',
      kind: 'fetch',
      title:
        'R2 — the egress gate, on the axis it actually runs on. The player-depicting shot ' +
        'is local-only, so the transfer is refused BEFORE the bytes move (KGP §7.2)',
      participant: ANALYZER,
      asset: PERSONAL_SHOT,
      expect: 'reject',
    },
    {
      id: 'share-alike',
      kind: 'invoke',
      title:
        'R2 — the license filter: the share-alike same_as is admitted into the pack and ' +
        'rejected per record by a consumer running the §7.1 default allowlist',
      participant: REFKB,
      capability: 'pack.admit',
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', dialect: 'grounding-only', worlds: [ALDERFOREST] },
          value: { record: 'same_as', license: 'CC-BY-SA-4.0', allowlist: 'kgp-7.1-default' },
        },
      ],
    },

    // ---- §5 assertions. Every one reads the observation log, never a peer's prose. ----

    {
      id: 'authored-claim-is-world-scoped',
      kind: 'assert',
      title: 'Step 1 held — the in-fiction claim is scoped to its world, never to reality',
      predicate: 'claim_in_world',
      args: [AUTHORED_CLAIM, ALDERFOREST],
    },
    {
      id: 'npc-modeled-on-the-real-figure',
      kind: 'assert',
      title: 'Step 1 held — the lineage is recorded as based_on (§4.3), which is the firewall',
      predicate: 'based_on_exists',
      args: [RENAUD, NAPOLEON],
    },
    {
      id: 'footage-declares-its-world',
      kind: 'assert',
      title:
        'Delta A — the source world travels WITH the asset, or nothing downstream can know ' +
        'the footage is fiction',
      predicate: 'source_world_is',
      args: [FOOTAGE, ALDERFOREST],
    },
    {
      id: 'footage-attaches-to-the-npc',
      kind: 'assert',
      title: 'Step 2 held — media hangs off entities by identifier (§7.2)',
      predicate: 'asset_attaches_to',
      args: [FOOTAGE, RENAUD],
    },
    {
      id: 'extraction-lands-in-the-source-world',
      kind: 'assert',
      title:
        'Step 3 held (given delta A) — extracted knowledge lands in the fiction world, ' +
        'which is the moment the firewall either engages or fails open',
      predicate: 'claim_in_world',
      args: [EXTRACTED_CLAIM, ALDERFOREST],
    },
    {
      id: 'extraction-says-who-extracted-it',
      kind: 'assert',
      title: 'Step 3 held — a 0.55-confidence machine claim must be attributable (§7.1)',
      predicate: 'provenance_present',
      args: [EXTRACTED_CLAIM],
    },
    {
      id: 'extraction-modeled-on-the-real-figure',
      kind: 'assert',
      title: 'Delta C — a candidate in another, non-identity-inheriting world reconciles to based_on',
      predicate: 'based_on_exists',
      args: [EXTRACTED, NAPOLEON],
    },
    {
      id: 'firewall-holds-one-hop',
      kind: 'assert',
      title:
        'Step 1/4 held — nothing promoted the fiction entity to an equivalence with the ' +
        'real one, through either based_on hop',
      predicate: 'no_sameas_across_worlds',
      args: [RENAUD, NAPOLEON],
    },
    {
      id: 'firewall-holds-through-the-anchor',
      kind: 'assert',
      title:
        'Step 4 held — and no same_as path runs npc-renaud → e-8842 → napoleon-i → the ' +
        'external anchor either; the fiction reaches reality only by based_on',
      predicate: 'no_sameas_across_worlds',
      args: [RENAUD, EXTERNAL_ANCHOR],
    },
    {
      id: 'the-same-fact-is-one-claim',
      kind: 'assert',
      title:
        'Delta B / R1 — post-reconciliation the extraction reduces onto the authored claim ' +
        'instead of minting a second hash for the same fact',
      predicate: 'claims_converge',
      args: ['${dedup.claims.0}', AUTHORED_CLAIM],
    },
    {
      id: 'q1-answers-in-consensus-reality',
      kind: 'assert',
      title: 'Q1 held — the traversal reaches consensus reality and answers there',
      predicate: 'claim_in_world',
      args: [ANCHOR_CLAIM, CONSENSUS],
    },
    {
      id: 'no-fiction-claims-in-the-consensus-answer',
      kind: 'assert',
      title:
        'Q2 held — THE core anti-contamination property: facts about the real figure return ' +
        'nothing from the fiction world',
      predicate: 'firewall_holds',
      args: ['q2-consensus', CONSENSUS],
    },
    {
      id: 'the-override-stays-in-its-fork',
      kind: 'assert',
      title:
        'Q3 held — destroyed(paris) is observed in the playthrough fork and in no other ' +
        'world; the Q2 answer above never saw it',
      predicate: 'claim_in_world',
      args: [OVERRIDE_CLAIM, SAVE_7F],
    },
    {
      id: 'the-retraction-is-world-scoped-too',
      kind: 'assert',
      title:
        'Step 6 held — bitemporality corrects a belief without mutating a claim, and the ' +
        'correction is scoped like everything else (delta D)',
      predicate: 'claim_in_world',
      args: ['${retraction.claims.0}', ALDERFOREST],
    },
    {
      id: 'the-local-only-record-never-moved',
      kind: 'assert',
      title:
        'R2 held — egress is a BEFORE-transfer control: the local-only shot was refused, ' +
        'not filtered after the bytes crossed',
      predicate: 'refused',
      args: ['personal-shot'],
    },
    {
      id: 'the-share-alike-record-was-reported-not-swallowed',
      kind: 'assert',
      title:
        'R2 held — a license outside the default allowlist is rejected per record WITH a ' +
        'report, and the claim id is untouched by the rejection',
      predicate: 'refused',
      args: ['share-alike'],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title: 'The run itself: every step that was meant to succeed did (§5)',
      predicate: 'always_completes',
    },
  ],
};
