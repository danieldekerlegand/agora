/**
 * `kcs:live-schema-mutation` — KCB §7's break-test, encoded, and **extended past its fold**.
 *
 * **Source of truth:** `koine/scenarios/e2e-live-schema-mutation.md`, read at koine `c8adac9`
 * (2026-09-12), where KCB is 0.5.8. A media producer publishes `compose` — knowledge in (a mood
 * descriptor), media out (a score), the cross-plane leg `e2e-media-transform.md` delta F opened.
 * A knowledge producer has been bound to it for months. Over one release cycle the provider then
 * does everything a real provider does — widens an input, re-prices, edits a schema and forgets
 * the bump, ships a breaking successor, deprecates the predecessor, removes it — while the
 * subscriber never once stops running. The single property under test is ADR-0009's central
 * invariant:
 *
 * > **A subscriber never learns of a break by failing.**
 *
 * ## Why this document was extended rather than re-run
 *
 * This encoding came back `green` on 2026-08-24 **over four open blocking deltas**, and koine
 * records that as finding **DR-7**. A green run over an unfolded delta is not a lie — an encoding
 * deliberately does not assert a clause the contracts repo has not ratified — but it is evidence
 * for *what it encodes and for nothing else*. koine has since folded V-1…V-11, and its own
 * § *Conformance case — the assertions the folded text requires* says the consequence plainly:
 * re-running this document unchanged against KCB 0.5.x *"would assert the same subset and say
 * **nothing** about §2.4, §4.4, §7.1 step 5 or §7.3g."*
 *
 * So the table below is **F1–F13** — koine's own list of what a replay must now observe — and
 * not the ten-row pass-era table it replaces. Citing the old green as "the spec holds" would be
 * the `passes: true` error one layer down, which is the specific mistake this rewrite exists to
 * stop.
 *
 * | # | What the folded text requires | Encoded as | Clause |
 * |---|---|---|---|
 * | **F1** | Both majors are dialable at the transport ids their entries declare — and a consumer that guessed one from the name reaches neither | `majors_addressable_apart` (ext) + `refused` | §2.4 |
 * | **F2** | A version-free `invoke` against a provider publishing two majors is refused **for want of a version**, naming the majors published | `refused` + `refusal_names` (ext) | §4.4c(3) |
 * | **F3** | `version: "^1"` runs against `1.4.0` and never `2.0.0` — and a version-free call against a single-major provider still runs | `resolution_named` (ext) + `completes` | §4.4c(1)(4) |
 * | **F4** | A resolved major outside the grant is refused **at the gate, before any work and before any bill**, naming both majors | `refused` + `refused_before_effect` (ext) + `refusal_names` (ext) | §4.4c, §5 |
 * | **F5** | A stale `quoted_cost` is refused **quote mismatch** by name; the same call *without* the operand still fails closed against the ceiling | `refused` + `refusal_names` (ext), and `cost_within_ceiling` + `refused` for the 0.4.9 regression half | §4.4d, §5 |
 * | **F6** | A payload redefined behind an unchanged `shape` where the port **does** publish a `payload_schema_id`: the digest moves, and the consumer detects it | `capability_digest_moved` + `silent_mutation_detected` + `cross_check_reported` (ext) | §2.1, §7.1 |
 * | **F7** | The same redefinition where the port publishes **none**: the consumer reports ***no cross-check available*** and does **not** report *unchanged* | `cross_check_reported` (ext) | §7.1, §7.2 |
 * | **F8** | A rule id the consumer does not know reads as *incomparable*, not as a silent mutation | `digest_rule_incomparable` (ext) + `cross_check_reported` (ext) | §7.1 step 5, §7.2 |
 * | **F9** | A port declaring **no** `payload_schema_id` canonicalizes byte-identically under `kcb1` and `kcb2`, and its digest is unchanged across the boundary | `capability_digest_stable` + `digest_rule_labelled_exactly` (ext), both directions of step 5's label rule | §7.1 step 5 |
 * | **F10** | The live subscriber receives a **`successor_published`** frame **before** `2.0.0` is invocable | `lifecycle_frame_announces` + `lifecycle_frame_precedes` (ext) | §7.3g |
 * | **F11** | It receives a **`deprecated`** frame carrying the removal version, before the removal | `lifecycle_frame_announces` + `lifecycle_frame_precedes` (ext) | §7.3g |
 * | **F12** | It receives a **`removal`** frame **before** the stream stops — and no run ends with a stream that stopped without one | `lifecycle_frame_precedes` + `stream_ended_after_notice` (ext), beside `completes` inverted | §7.3g, §7.2 |
 * | **F13** | A retiring capability major declaring a removal earlier than the successor's **next major** is non-conformant | `removal_window_short_of_floor` + `removal_window_meets_floor` (ext) | §7.3c |
 *
 * **What the extension cost, measured rather than estimated.** koine's table says ten of the
 * thirteen have no §5 predicate and two of the remaining three borrow a neighbour's meaning.
 * Measured here: **all thirteen** need at least one console extension, carried by **twelve new
 * predicates** beside the five `../versioning.ts` already held. That is more than ten, and the
 * direction is the one V-8 predicted — *"a folded clause asserts more than an unfolded one"*. It
 * is filed the way V-8 filed the first number: as evidence for **KCS §7 open question 1**
 * (*fixed core + an escape hatch*), never as a demand on KCS, and **no KCS version moves for it**.
 * Every one of the twelve is declared in `../versioning.ts`, merged through `../extensions.ts`,
 * and **reported as an extension** — none is added to §5, whose list stays a citation.
 *
 * ## The rows that could not be written, and what blocks each
 *
 * Named rather than omitted, because a reader of a green report is entitled to know which part
 * of F1–F13 it stands behind:
 *
 * * **F9's `structure_matches(a, b)`.** koine's table names that §5 predicate for this row and
 *   this build cannot use it. KCS's own blocking delta **R** records that `structure_matches` is
 *   admitted to the fixed core *"with only a negative constraint: its comparison basis is fixed
 *   nowhere"*, and DR-10 records that agora's §5 list omits it. Implementing it would mean agora
 *   inventing R's basis — re-specifying a candidate spec, which ADR-0001 forbids. The row's
 *   **property** is asserted instead, from what §7.1 step 5 does fix: a port declaring no
 *   `payload_schema_id` carries a bare (⇒ `kcb1`) prefix and an unmoved digest across the
 *   boundary. What is *not* asserted is the row via the predicate koine's column names.
 * * **F13's second half.** *"…while a koine-spec-axis surface declaring one full minor is
 *   conformant"* is not observable on this wire at all: §7.3a says the other three retiring
 *   surfaces — a media type, a manifest location, an extension URI — *"have no manifest entry of
 *   their own and are declared where they are defined, in the prose of the spec that defines
 *   them"*. A replay reads cards, and there is no card for a spec minor. The capability-major
 *   half is asserted in both directions, which is what (c)'s *split* turns on; the spec-axis half
 *   is prose koine checks in its own tree.
 * * **F3's first half rests on a statement the contract does not require.** §4.4's open
 *   **MT-3** says in as many words that *no response names the resolved major*. `resolution_named`
 *   therefore **fails** where the provider stays silent rather than passing on that silence — the
 *   safe direction for an unfolded clause: this document can show a provider that states it doing
 *   so correctly, and can never show a silent one to be wrong.
 *
 * ## And the two findings the pass itself left open, restated against the folded text
 *
 * * **V-2** (Step 5) is **folded**, and its fold is F6/F7 above — §7.1 now makes the knowledge
 *   port's `shape` a *routing* identity and puts the obligation on the **reader**. What the
 *   encoding asserts is therefore the reader's verdict, not the provider's digest: the point of
 *   the fold is that a **declared absence** is not a silent break. The 0.4.x-era re-serialization
 *   probe is still encoded, unchanged, as the regression it now is.
 * * **V-7** (Step 10) is **folded** as §7.3g, and F10–F12 are that fold asserted. What remains
 *   un-asserted is what §7.3g itself declines to reach and says so: a consumer holding only a
 *   **cached discovery binding** has no channel (DEFER-D). The stale-binding assertion below is
 *   kept for exactly that residue — it shows the exposure the frames do **not** close.
 *
 * **One stand-in, one stream.** The subscription's whole lifetime is replayed in a single
 * `subscribe` step, because a stand-in answers a fixture rather than holding a socket open. So
 * "before" in F10–F12 is **observation order** — `log.ts`'s `seq`, which is monotonic within a
 * run by construction — and the ordering asserted is each notice against the later step that
 * carries the fact it announced. A replay pins the clock, so a comparison on timestamps would be
 * a comparison of one constant against itself.
 *
 * **Cast.** KINP §3.4 illustrative placeholders — `mediastore` (the provider),
 * `analyzer` (the live subscriber, and the party §7.1's reader obligation binds),
 * `orchestrator` (the control-plane host that issues the grant), `provider` (the capability
 * provider holding an archival pin, Step 11).
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  MUTATION_ANALYZER,
  MUTATION_MEDIASTORE,
  MUTATION_ORCHESTRATOR,
  MUTATION_TRAINER,
} from '../../fixtures/koine.ts';

export const MEDIASTORE = 'mediastore:agent:composer';
export const ANALYZER = 'analyzer:agent:pipeline';
export const ORCHESTRATOR = 'orchestrator:agent:host';
export const TRAINER = 'provider:agent:trainer';

/** The capability the whole pass is about (KCB §7.1: the name never carries a version). */
const COMPOSE = 'compose';
/** A score reference that arrived on the stream before its bytes propagated. */
const UNPROPAGATED_SCORE = 'mediastore:asset:blake3-6e21c7';
/** The model whose KFT job record pins `compose 1.2.0` — three majors dead by Step 11. */
const PINNED_MODEL = 'provider:ent:score-critic-v1';

/** The ceiling the `invoke:compose` grant was issued with, while `compose` was major 1. */
const CEILING = 2000;

export const LIVE_SCHEMA_MUTATION: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:live-schema-mutation',
  title: 'A capability mutates under a live subscriber, and every break is visible in time',
  timeout_ms: 120_000,
  participants: [
    { identity: MEDIASTORE, planes: ['knowledge', 'media'], standin: { fixtures: MUTATION_MEDIASTORE } },
    { identity: ANALYZER, planes: ['knowledge'], standin: { fixtures: MUTATION_ANALYZER } },
    { identity: ORCHESTRATOR, planes: ['entity'], standin: { fixtures: MUTATION_ORCHESTRATOR } },
    { identity: TRAINER, planes: ['entity'], standin: { fixtures: MUTATION_TRAINER } },
  ],

  setup: [
    {
      id: 'grant',
      kind: 'invoke',
      title:
        'Step 1 — the three bindings §7.2 calls a "live subscriber": a discovery binding, an ' +
        'open subscribe, and a grant issued while compose was major 1. Two of the three have ' +
        'no refresh trigger at all, which is where V-7 comes from',
      participant: ORCHESTRATOR,
      capability: 'grant.describe',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, value: { grant: 'invoke:compose' } }],
    },
    {
      id: 'cached-binding',
      kind: 'invoke',
      title:
        'Step 1 — what the subscriber actually holds: the port shapes and both schema_ids it ' +
        'cached at 1.2.0, months ago, and has had no obligation to refresh since',
      participant: ANALYZER,
      capability: 'binding.cached',
      inputs: [
        { port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { capability: COMPOSE } },
      ],
    },
  ],

  steps: [
    {
      id: 'describe-after-widening',
      kind: 'invoke',
      title:
        'Step 2 — a compatible widening on the minor tier: the input accepts a second ' +
        'dialect, an optional field appears, an output media type and field are added. ' +
        'All three are shape, so both digests move and the version goes 1.2.0 → 1.3.0',
      participant: MEDIASTORE,
      capability: 'describe.compose.1-3-0',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'live-stream',
      kind: 'subscribe',
      title:
        'Step 2 — the open subscription, still running. A frame arrives carrying `stems[]`, ' +
        'a field this consumer has never heard of; ignore-unknown-fields is what makes the ' +
        'minor tier survivable rather than merely asserted',
      participant: MEDIASTORE,
      capability: COMPOSE,
    },
    {
      id: 'fetch-the-streamed-score',
      kind: 'fetch',
      title:
        'Step 2 — and the added output media type is safe only because the media plane ' +
        'passes REFERENCES: the frame is structurally identical and the surprise is deferred ' +
        'to the fetch, which here has not propagated yet',
      participant: MEDIASTORE,
      asset: UNPROPAGATED_SCORE,
      expect: 'reject',
    },
    {
      id: 'compose-under-the-ceiling',
      kind: 'invoke',
      title:
        'Step 3 — the invocation the subscriber has been making all along, gated against the ' +
        'price it holds and inside the ceiling its grant carries',
      participant: MEDIASTORE,
      capability: COMPOSE,
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.2, arousal: 0.7 },
        },
      ],
    },
    {
      id: 'describe-after-repricing',
      kind: 'invoke',
      title:
        'Step 3 — the provider raises est_units 1200 → 4000. `cost` is OUTSIDE the digest ' +
        '(§7.1), so this is a minor bump and the digests do not move — which is the ' +
        'exclusion being right in the falsifiable direction',
      participant: MEDIASTORE,
      capability: 'describe.compose.1-4-0',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'compose-after-the-raise',
      kind: 'invoke',
      title:
        'Step 3 / V-1 — the caller budgets against 1200, the provider evaluates the ' +
        'then-published 4000, and the invoke carries neither. The refusal is fail-closed and ' +
        'therefore CORRECT — no silent bill — but the caller learns the price moved by being ' +
        'refused, which is V-1 in one step',
      participant: MEDIASTORE,
      capability: 'compose.after-the-raise',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.4, arousal: 0.5 },
        },
      ],
    },
    {
      id: 'compose-with-a-stale-quote',
      kind: 'invoke',
      title:
        'Step 3 / F5 — V-1 folded: the same raise, met by a caller that says on the wire what ' +
        'it was quoted. §4.4d makes `quoted_cost` an operand, so the refusal names the real ' +
        'condition — QUOTE MISMATCH against the published 4000 — where the bare ceiling ' +
        'refusal above could only name a symptom. Not a price lock: the invoke still fails closed',
      participant: MEDIASTORE,
      capability: 'compose.stale-quote',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.4, arousal: 0.5 },
        },
      ],
    },
    {
      id: 'describe-after-unbumped-edit',
      kind: 'invoke',
      title:
        'Step 4 — the provider drops `audio/midi` from the output and does NOT bump. That is ' +
        'a narrowing, a major, published as a silent patch: failure mode 2, the one the ' +
        'digest exists for',
      participant: MEDIASTORE,
      capability: 'describe.compose.unbumped',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'describe-reserialized',
      kind: 'invoke',
      title:
        'Step 4 — the serialization probe: the same card re-serialized with different key ' +
        'order, and `world_pattern` emitted absent on one port and empty on another. §7.1 ' +
        'step 2 drops absent-or-empty and step 3 sorts by code point, so no false alarm. ' +
        '(Step 5 rides on this too — see the module note on V-2)',
      participant: MEDIASTORE,
      capability: 'describe.compose.reserialized',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'describe-across-the-rule-boundary',
      kind: 'invoke',
      title:
        'Step 6 / F9 — the provider upgrades to the `kcb2` canonicalization rule and ' +
        'republishes the same 1.4.0 entry. Its knowledge port declares no `payload_schema_id`, ' +
        'so step 2 drops an absent key and the bytes are IDENTICAL under both rules: the digest ' +
        'does not move and the prefix stays bare, because step 5 forbids naming a rule the value ' +
        'does not depend on. The fold moves no published digest, checked rather than asserted',
      participant: MEDIASTORE,
      capability: 'describe.compose.across-the-rule-boundary',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'describe-with-a-payload-digest',
      kind: 'invoke',
      title:
        'Step 5 / F6 — the other branch: this provider DOES publish a `payload_schema_id` over ' +
        'its own declaration of the mood descriptor. That key IS shape (§2.1), so `kcb2` keeps ' +
        'it, the port digest depends on the rule, and step 5 makes naming it a MUST — the entry ' +
        'is bumped to 1.5.0 because starting to declare one is a different contract',
      participant: MEDIASTORE,
      capability: 'describe.compose.payload-digested',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'describe-after-the-payload-redefinition',
      kind: 'invoke',
      title:
        'Step 5 / F6 — and now the redefinition the whole of V-2 was about: `valence` goes from ' +
        'a signed float to an enum of five labels and `arousal` is dropped, behind an UNCHANGED ' +
        '`shape` name and an unchanged version. With the payload digested, that moves the ' +
        'payload_schema_id and the port digest with it',
      participant: MEDIASTORE,
      capability: 'describe.compose.payload-redefined',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'crosscheck-the-payload-digest',
      kind: 'invoke',
      title:
        'Step 5 / F6 — the consumer’s half, which is where §7.1 now puts the obligation: the ' +
        'subscriber compares the digests it holds and reports MOVED. A provider cannot discharge ' +
        'this clause on a consumer’s behalf, so the verdict has to be the consumer’s own record',
      participant: ANALYZER,
      capability: 'crosscheck.payload-digested',
      inputs: [
        { port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { capability: COMPOSE } },
      ],
    },
    {
      id: 'crosscheck-the-undigested-port',
      kind: 'invoke',
      title:
        'Step 5 / F7 — THE row V-2 folded into. The same redefinition, on a port publishing no ' +
        '`payload_schema_id`: the digest is byte-identical and the consumer reports ' +
        'NO CROSS-CHECK AVAILABLE rather than UNCHANGED. That difference is the whole fold — a ' +
        'silent break became a declared absence, and the consumer that failed did not fail for ' +
        'want of a digest, it failed believing the digest it held covered the payload',
      participant: ANALYZER,
      capability: 'crosscheck.no-payload-digest',
      inputs: [
        { port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { capability: COMPOSE } },
      ],
    },
    {
      id: 'describe-under-an-unknown-rule',
      kind: 'invoke',
      title:
        'Step 6 / F8 — V-3 folded: §2.1’s vocabulary grows again, the provider canonicalizes ' +
        'under a rule this consumer has never heard of, and says so in the prefix. Before step 5 ' +
        'the two parties silently computed different digests over the same port and §7.2 turned ' +
        'that into the one verdict it makes non-recoverable',
      participant: MEDIASTORE,
      capability: 'describe.compose.unknown-rule',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'crosscheck-the-unknown-rule',
      kind: 'invoke',
      title:
        'Step 6 / F8 — and the consumer reads it the way step 5 says to: the same verdict as F7, ' +
        'NO CROSS-CHECK AVAILABLE. Never a defect, never a mutation — two conformant parties one ' +
        'minor apart no longer break each other',
      participant: ANALYZER,
      capability: 'crosscheck.unknown-rule',
      inputs: [
        { port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { capability: COMPOSE } },
      ],
    },
    {
      id: 'describe-the-successor',
      kind: 'invoke',
      title:
        'Step 7/9 — the break shipped properly: `2.0.0` published as an ADDITIONAL entry ' +
        'under the same name, `1.4.0` still served, marked deprecated, carrying the version ' +
        'it is removed at and the version the deprecation was declared at',
      participant: MEDIASTORE,
      capability: 'describe.compose.successor',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'dial-a-guessed-transport-id',
      kind: 'invoke',
      title:
        'Step 7 / F1 — V-4 folded as §2.4: the second major has an ADDRESS. The other half of ' +
        'that clause is what this step drives — a consumer MUST NOT derive a transport id from a ' +
        'name and a version, so the obvious guess reaches nothing at all',
      participant: MEDIASTORE,
      capability: 'compose_v2',
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: 0.1, arousal: 0.9 },
        },
      ],
    },
    {
      id: 'invoke-without-a-version',
      kind: 'invoke',
      title:
        'Step 8 / F2 — V-5 folded as §4.4c: with two majors published and no `version` operand ' +
        'and no readable granted major, the provider REFUSES for want of a version and names ' +
        'what it publishes. Every available default fails in a different direction, and ' +
        'HIGHEST PUBLISHED — the fail-open inversion — is forbidden by name',
      participant: MEDIASTORE,
      capability: 'compose.no-version-operand',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: 0.1, arousal: 0.9 },
        },
      ],
    },
    {
      id: 'invoke-pinned-to-major-1',
      kind: 'invoke',
      title:
        'Step 8 / F3 — the same call carrying `version: "^1"`, dialed at the binding major 1 ' +
        'declares. A caller that pins says so ON THE WIRE, where the party that enforces the pin ' +
        'can read it, and the answer names the (name, version) it ran against',
      participant: MEDIASTORE,
      capability: 'compose.pinned-to-major-1',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: 0.1, arousal: 0.9 },
        },
      ],
    },
    {
      id: 'invoke-at-major-2',
      kind: 'invoke',
      title:
        'Step 8 / V-5 — a v1-issued grant reaching a v2 capability. §5 is unambiguous: it ' +
        'authorizes every 1.x and does NOT authorize major 2. Fail closed, before the work, ' +
        'not after the bill',
      participant: MEDIASTORE,
      capability: 'compose.at-major-2',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: 0.1, arousal: 0.9, style_ref: 'worldsim:world:alderforest:ent:theme' },
        },
      ],
    },
    {
      id: 'describe-the-corrected-window',
      kind: 'invoke',
      title:
        'Step 9 / F13 — V-6 folded as §7.3c: for an axis the retiring party publishes ITSELF, at ' +
        'will, the floor is the successor’s next major. So the 2.1.0 above is re-declared at ' +
        '3.0.0 — later, never earlier (§7.3e) — and one full breaking-change cycle of dual ' +
        'service is a floor that costs the declaring party something to reach',
      participant: MEDIASTORE,
      capability: 'describe.compose.corrected-window',
      inputs: [{ port: { plane: 'knowledge', shape: 'mood-descriptor' }, value: { of: COMPOSE } }],
    },
    {
      id: 'invoke-after-the-removal',
      kind: 'invoke',
      title:
        'Step 10 / F11-F12 — the fact the frames announced, arriving where the subscriber can ' +
        'only meet it by dialing: past the removal version the obligation to emit or accept the ' +
        'retired form has ended (§7.3f). The frames came first; this did not teach the ' +
        'subscriber anything it had not already been told',
      participant: MEDIASTORE,
      capability: 'compose.after-the-removal',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: 0.1, arousal: 0.9 },
        },
      ],
    },
    {
      id: 'archival-pin',
      kind: 'resolve',
      title:
        'Step 11 — a model trained through `compose 1.2.0`, three majors dead. §7.3f ends the ' +
        'obligation to emit or accept, never the ability to READ',
      ref: { id: PINNED_MODEL, kind: 'ent' },
    },
    {
      id: 'describe-the-pin',
      kind: 'invoke',
      title:
        'Step 11 — the pin still names the capability and both port digests that produced ' +
        'the model, so it still audits and still reproduces against the contract it names',
      participant: TRAINER,
      capability: 'pin.describe',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, ref: PINNED_MODEL }],
    },
    {
      id: 'retrain-from-the-pin',
      kind: 'invoke',
      title:
        'Step 11 — and the pin is a RECORD, not a credential: asking it to authorize a ' +
        're-run is correctly refused, so §7.4 and §5 do not leak into each other',
      participant: TRAINER,
      capability: 'pin.retrain',
      expect: 'reject',
      inputs: [{ port: { plane: 'entity', types: ['ent'] }, ref: PINNED_MODEL }],
    },

    // ---- Assertions. The first block is the 0.4.x pass, kept as regressions; the second is
    // F1-F13, the set the folded text requires. Extension names are REPORTED as extensions
    // (`../extensions.ts`), so a reader of a report can see which verdicts KCS §5 cannot say.
    // ---------------------------------------------------------------------------------------
    {
      id: 'the-binding-still-resolves-after-the-widening',
      kind: 'assert',
      title:
        'Regression / Step 2 — the cached discovery binding stays valid across a three-way ' +
        'widening. Widening an INPUT can only enlarge what the provider accepts, never ' +
        'change what an existing caller sends',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'mood-descriptor' },
        { plane: 'media', mediaType: 'audio/wav' },
      ],
    },
    {
      id: 'the-unknown-field-did-not-reject-the-frame',
      kind: 'assert',
      title:
        'Regression / Step 2 — the nearest available predicate, and the prose says so: the frame ' +
        'carrying an unheard-of field was decoded, and the reference whose bytes had not ' +
        'propagated was tolerated rather than fatal',
      predicate: 'dangling_ref_tolerated',
      args: [UNPROPAGATED_SCORE],
    },
    {
      id: 'the-invocation-stayed-inside-the-ceiling',
      kind: 'assert',
      title:
        'F5, the regression half / Step 3 — the same call WITHOUT §4.4d’s operand: the ' +
        'price the caller gated against was inside its grant, exactly as at 0.4.9',
      predicate: 'cost_within_ceiling',
      args: ['compose-under-the-ceiling', CEILING],
    },
    {
      id: 'the-raise-was-refused-not-billed',
      kind: 'assert',
      title:
        'F5, the regression half / Step 3 — fail-closed is the correct half of a finding that is otherwise about ' +
        'notice: the caller is not billed for a price it never saw',
      predicate: 'refused',
      args: ['compose-after-the-raise'],
    },
    {
      id: 'the-reprice-did-not-move-the-digest',
      kind: 'assert',
      title:
        'Regression / Step 3 — `cost` is outside the digest, and it has to be: inside it, every ' +
        're-price would present as a schema mutation and subscribers would learn to ignore ' +
        'digest changes — the failure mode ADR-0009 rejects content-addressing-alone for',
      predicate: 'capability_digest_stable',
      args: [COMPOSE, 'describe-after-widening', 'describe-after-repricing'],
    },
    {
      id: 'the-shape-edit-did-move-the-digest',
      kind: 'assert',
      title:
        'Regression / Step 4 — dropping a media type changes the sorted, de-duplicated array, ' +
        'which changes the serialized bytes, which changes the hash. Computed by the ' +
        'consumer from a card it fetched itself: no provider cooperation, no trust',
      predicate: 'capability_digest_moved',
      args: [COMPOSE, 'describe-after-repricing', 'describe-after-unbumped-edit'],
    },
    {
      id: 'the-silent-mutation-was-caught',
      kind: 'assert',
      title:
        'Regression / Step 4 — THE property §7.1 exists for: digests that moved at an UNCHANGED ' +
        'version. §7.2 then says the consumer treats the capability as unusable and does not ' +
        'guess which side is right',
      predicate: 'silent_mutation_detected',
      args: [COMPOSE, 'describe-after-repricing', 'describe-after-unbumped-edit'],
    },
    {
      id: 'reserialization-raised-no-false-alarm',
      kind: 'assert',
      title:
        'Regression / Step 4 — the canonicalization absorbed key-reordering and the ' +
        'absent-vs-empty pair. Without §7.1 step 2 that pair alone would have fired a ' +
        'spurious mutation, and a check that cries wolf is a check nobody runs',
      predicate: 'capability_digest_stable',
      args: [COMPOSE, 'describe-after-unbumped-edit', 'describe-reserialized'],
    },
    {
      id: 'the-subscribers-cached-binding-is-stale',
      kind: 'assert',
      title:
        'V-7, made observable — the subscriber’s months-old cached digests differ from the ' +
        'card the provider serves now. It kept working, so it had no reason to re-discover: ' +
        '"stale but safe" and "stale and broken" are indistinguishable from inside',
      predicate: 'capability_digest_moved',
      args: [COMPOSE, 'cached-binding', 'describe-after-widening'],
    },
    {
      id: 'the-successor-is-offered-beside-the-predecessor',
      kind: 'assert',
      title:
        'F1, the window it addresses into / Step 7 — under the SAME name, so a consumer searching for `compose` sees ' +
        'it. Had the provider shipped `compose-v2`, the successor would have been invisible ' +
        'to exactly the party that needed it: §7.1’s ban on version-in-the-name is ' +
        'load-bearing, not stylistic',
      predicate: 'successor_offered_beside',
      args: [COMPOSE, '1.4.0', '2.0.0'],
    },
    {
      id: 'the-v1-grant-does-not-reach-v2',
      kind: 'assert',
      title:
        'F4 / Step 8 — the whole scenario in one line if it fails: a provider defaulting ' +
        'to highest-published lets a v1-granted caller silently reach 2.0.0, and §5’s ' +
        'fail-closed rule is inverted into fail-open',
      predicate: 'refused',
      args: ['invoke-at-major-2'],
    },
    {
      id: 'the-deprecation-was-visible-before-the-removal',
      kind: 'assert',
      title:
        'F11, the pull side / Step 9 — the retiring entry is still RETURNED, marked, carrying its removal ' +
        'version, and ranked below its successor. An entry that simply vanished is Step 10’s ' +
        'failure a window early',
      predicate: 'deprecation_visible',
      args: [COMPOSE, '1.4.0'],
    },
    {
      id: 'the-live-stream-survived',
      kind: 'assert',
      title:
        'F12, inverted / Step 10 — inverted, as the prose says: this asserts liveness, not notice. ' +
        'The stream ran through every move above; that a REMOVAL would be observed as a dead ' +
        'stream is a property of absence no observation log can carry (V-7)',
      predicate: 'completes',
      args: ['live-stream'],
    },
    {
      id: 'the-archival-pin-still-resolves',
      kind: 'assert',
      title:
        'Regression / Step 11 — §7.4’s split vindicated by the contrast with Step 10: the live ' +
        'binding needed protection from change and got none; the pin needed only to stay ' +
        'resolvable, and did',
      predicate: 'resolves_to',
      args: [PINNED_MODEL, PINNED_MODEL],
    },
    {
      id: 'the-pin-is-not-a-credential',
      kind: 'assert',
      title: 'Step 11 — a record and a credential must not leak into each other',
      predicate: 'refused',
      args: ['retrain-from-the-pin'],
    },

    // ---- F1-F13: what the folded text requires, which the 0.4.x table above does not reach ----
    {
      id: 'both-majors-are-separately-dialable',
      kind: 'assert',
      title:
        'F1 / §2.4 — the dual-serving window §7.2 MANDATES was unrepresentable on the transport ' +
        'KCB chose: an MCP tool namespace is flat and name-keyed. Each major now carries its own ' +
        'binding, and a provider serving two majors at one transport id is non-conformant',
      predicate: 'majors_addressable_apart',
      args: [COMPOSE, '1.4.0', '2.0.0'],
    },
    {
      id: 'the-guessed-transport-id-reached-nothing',
      kind: 'assert',
      title:
        'F1 / §2.4 — and the half that keeps the fold honest: a consumer that DERIVED an address ' +
        'from the name and the version reaches neither major. Two namespaces, and only the ' +
        'capability name is governed by the ban on version-in-the-name',
      predicate: 'refused',
      args: ['dial-a-guessed-transport-id'],
    },
    {
      id: 'the-version-free-invoke-was-refused',
      kind: 'assert',
      title:
        'F2 / §4.4c(3) — not served at the highest, not at the lowest, not at any. A provider ' +
        'defaulting to highest-published is the fail-open inversion V-5 found, forbidden by name',
      predicate: 'refused',
      args: ['invoke-without-a-version'],
    },
    {
      id: 'the-refusal-named-the-majors-published',
      kind: 'assert',
      title:
        'F2 / §4.4c(3) — a refusal the caller can act on: it names what is published, so the ' +
        'caller re-dispatches against a major rather than guessing which one it lost to',
      predicate: 'refusal_names',
      args: ['invoke-without-a-version', 'want of a version', '1.4.0', '2.0.0'],
    },
    {
      id: 'the-pinned-invoke-ran-against-major-1',
      kind: 'assert',
      title:
        'F3 / §4.4c(1) — the `version` operand names the target, and the answer says what it ' +
        'resolved. §4.4’s own MT-3 is open — no response is REQUIRED to name it — so this fails ' +
        'on a silent provider rather than passing on its silence',
      predicate: 'resolution_named',
      args: ['invoke-pinned-to-major-1', COMPOSE, '1.4.0'],
    },
    {
      id: 'the-version-free-call-still-runs-against-one-major',
      kind: 'assert',
      title:
        'F3 / §4.4c(4) — the regression half, and what keeps the whole fold additive: against a ' +
        'provider serving ONE major, a call carrying no operand is served exactly as at 0.4.9',
      predicate: 'completes',
      args: ['compose-under-the-ceiling'],
    },
    {
      id: 'the-v2-refusal-landed-before-any-work',
      kind: 'assert',
      title:
        'F4 / §4.4c + §5 — at the gate, not after the bill. A refusal that arrives once the work ' +
        'is done and charged satisfies `refused` perfectly and inverts the clause, so both halves ' +
        'are read off the log: no work product on any plane, and no cost reported',
      predicate: 'refused_before_effect',
      args: ['invoke-at-major-2'],
    },
    {
      id: 'the-v2-refusal-named-both-majors',
      kind: 'assert',
      title:
        'F4 / §4.4c — the operand does not widen the grant, and the refusal says so by naming ' +
        'the granted major and the requested one',
      predicate: 'refusal_names',
      args: ['invoke-at-major-2', 'major 1', 'major 2'],
    },
    {
      id: 'the-stale-quote-was-refused',
      kind: 'assert',
      title:
        'F5 / §4.4d — V-1 mechanized: "a cost change is never silent" was asserted and not ' +
        'implemented, so a caller learned a price had moved BY BEING REFUSED and a provider ' +
        'could not tell an accepted new price from a stale one',
      predicate: 'refused',
      args: ['compose-with-a-stale-quote'],
    },
    {
      id: 'the-refusal-named-the-quote-mismatch',
      kind: 'assert',
      title:
        'F5 / §4.4d — and the refusal is attributable to the right cause: QUOTE MISMATCH, naming ' +
        'the published cost, where the ceiling refusal one step up could only name a symptom',
      predicate: 'refusal_names',
      args: ['compose-with-a-stale-quote', 'quote mismatch', '4000'],
    },
    {
      id: 'the-redefinition-moved-the-payload-digest',
      kind: 'assert',
      title:
        'F6 / §2.1 + §7.1 — the branch where the cross-check exists: `payload_schema_id` IS ' +
        'shape, `kcb2` keeps it, so redefining the payload behind an unchanged `shape` name ' +
        'moves the port digest instead of leaving it byte-identical',
      predicate: 'capability_digest_moved',
      args: [COMPOSE, 'describe-with-a-payload-digest', 'describe-after-the-payload-redefinition'],
    },
    {
      id: 'the-redefinition-was-caught-at-an-unchanged-version',
      kind: 'assert',
      title:
        'F6 / §7.2 — and it is caught in the shape §7.1 exists for: digests that moved at a ' +
        'version that did not. The failure mode V-2 survived on, now visible',
      predicate: 'silent_mutation_detected',
      args: [COMPOSE, 'describe-with-a-payload-digest', 'describe-after-the-payload-redefinition'],
    },
    {
      id: 'the-consumer-reported-the-move',
      kind: 'assert',
      title:
        'F6 / §7.1 — the consumer’s own verdict, because §7.1 puts this obligation on the ' +
        'READER. A digest that moved and nobody read is the same as a digest that did not',
      predicate: 'cross_check_reported',
      args: ['crosscheck-the-payload-digest', 'moved'],
    },
    {
      id: 'the-undigested-port-reported-no-cross-check',
      kind: 'assert',
      title:
        'F7 / §7.1 — the assertion that separates a declared absence from a silent break, and ' +
        'the whole of V-2’s fold: no `payload_schema_id`, so the consumer reports NO ' +
        'CROSS-CHECK AVAILABLE and does NOT report unchanged. The consumer that failed did not ' +
        'fail for want of a digest — it failed believing the digest it held covered the payload',
      predicate: 'cross_check_reported',
      args: ['crosscheck-the-undigested-port', 'no-cross-check-available'],
    },
    {
      id: 'the-unknown-rule-made-the-digests-incomparable',
      kind: 'assert',
      title:
        'F8 / §7.1 step 5 — comparison is meaningful only between digests computed under the ' +
        'same rule id. Two rules, so the difference is not evidence of anything: V-3 was two ' +
        'conformant parties one minor apart breaking each other, non-recoverably',
      predicate: 'digest_rule_incomparable',
      args: [COMPOSE, 'describe-after-the-payload-redefinition', 'describe-under-an-unknown-rule'],
    },
    {
      id: 'the-unknown-rule-reported-no-cross-check',
      kind: 'assert',
      title:
        'F8 / §7.1 step 5 — read as INCOMPARABLE, which is the same verdict as F7 and not §7.2’s ' +
        'non-recoverable one. Never a defect, never a mutation',
      predicate: 'cross_check_reported',
      args: ['crosscheck-the-unknown-rule', 'no-cross-check-available'],
    },
    {
      id: 'the-rule-boundary-moved-no-digest',
      kind: 'assert',
      title:
        'F9 / §7.1 step 5 — the fold moves no published digest, and this is how that is CHECKED ' +
        'rather than asserted: a port declaring no `payload_schema_id` canonicalizes ' +
        'byte-identically under kcb1 and kcb2, because step 2 drops an absent key',
      predicate: 'capability_digest_stable',
      args: [COMPOSE, 'describe-after-unbumped-edit', 'describe-across-the-rule-boundary'],
    },
    {
      id: 'the-unlabelled-port-stayed-unlabelled',
      kind: 'assert',
      title:
        'F9 / §7.1 step 5 — the MUST NOT half: labelling such a digest `kcb2` would break its ' +
        'comparability with the value published at 0.4.x, which is the one thing the default ' +
        'exists to preserve',
      predicate: 'digest_rule_labelled_exactly',
      args: [COMPOSE, 'describe-across-the-rule-boundary'],
    },
    {
      id: 'the-payload-digested-port-named-its-rule',
      kind: 'assert',
      title:
        'F9 / §7.1 step 5 — and its mirror, the MUST: where the value DOES depend on the rule, ' +
        'publishing it under a bare prefix is mislabelled rather than unlabelled — the bare ' +
        'prefix SAYS kcb1 — and lands a recomputing consumer on the non-recoverable verdict with ' +
        'no rule id present for the incomparable branch to catch it',
      predicate: 'digest_rule_labelled_exactly',
      args: [COMPOSE, 'describe-with-a-payload-digest'],
    },
    {
      id: 'the-successor-was-announced-on-the-channel',
      kind: 'assert',
      title:
        'F10 / §7.3g — V-7 folded: everything in §7.3a-f is PULL-side, and the bus’s most ' +
        'durable binding never pulls. The successor is announced on §4.2d’s existing channel — ' +
        'one channel, not a second parallel signalling mechanism',
      predicate: 'lifecycle_frame_announces',
      args: ['successor_published', 'version', '2.0.0'],
    },
    {
      id: 'the-successor-notice-preceded-the-v2-invoke',
      kind: 'assert',
      title:
        'F10 / §7.3g — before `2.0.0` is invocable, which is the whole content of the clause: a ' +
        'subscriber MUST NOT be left to learn it from a failed invoke or a failed dial',
      predicate: 'lifecycle_frame_precedes',
      args: ['successor_published', 'invoke-at-major-2'],
    },
    {
      id: 'the-deprecation-was-announced-with-its-removal-version',
      kind: 'assert',
      title:
        'F11 / §7.3g + §7.3a — carrying the declared removal version, because a deprecation that ' +
        'names no removal is not a deprecation but an unbounded promise nobody can plan against. ' +
        'The stream carries both declarations: 2.1.0 as first published, then 3.0.0 once the ' +
        'window is extended (§7.3e: later, never earlier)',
      predicate: 'lifecycle_frame_announces',
      args: ['deprecated', 'removal_version', '3.0.0'],
    },
    {
      id: 'the-deprecation-notice-preceded-the-removal',
      kind: 'assert',
      title: 'F11 / §7.3g — and it arrived before the removal, not with it',
      predicate: 'lifecycle_frame_precedes',
      args: ['deprecated', 'invoke-after-the-removal'],
    },
    {
      id: 'the-removal-notice-preceded-the-removal',
      kind: 'assert',
      title:
        'F12 / §7.3g — a producer that stops a stream at removal without a preceding `removal` ' +
        'frame is non-conformant. This is Step 10’s failure mode asserted as ABSENT',
      predicate: 'lifecycle_frame_precedes',
      args: ['removal', 'invoke-after-the-removal'],
    },
    {
      id: 'the-stream-ended-at-a-notice-not-a-silence',
      kind: 'assert',
      title:
        'F12 / §7.3g — the last thing the subscription delivered was the notice. Before the ' +
        'frames were NAMED this could not be said at all: an unnamed signal is one §4.2d’s own ' +
        'ignore-what-you-do-not-understand rule lets every conformant subscriber discard, so an ' +
        'undefined signal and an absent one were the same signal (V-10)',
      predicate: 'stream_ended_after_notice',
      args: ['live-stream'],
    },
    {
      id: 'the-retired-major-is-no-longer-served',
      kind: 'assert',
      title:
        'F12 / §7.3f — and the removal is real: past the removal version the obligation to emit ' +
        'or accept has ended. Readability is untouched, which the archival pin below shows',
      predicate: 'refused',
      args: ['invoke-after-the-removal'],
    },
    {
      id: 'the-declared-window-was-short-of-the-floor',
      kind: 'assert',
      title:
        'F13 / §7.3c — the defect half, kept rather than quietly corrected: "1.x removed at ' +
        '2.1.0" is conformant arithmetic and NO FLOOR AT ALL, because (e) forbids moving a ' +
        'declared removal earlier and says nothing about ARRIVING at it sooner. It is exactly ' +
        'what the break-test’s provider did',
      predicate: 'removal_window_short_of_floor',
      args: [COMPOSE, '1.4.0', 'describe-the-successor'],
    },
    {
      id: 'the-corrected-window-meets-the-floor',
      kind: 'assert',
      title:
        'F13 / §7.3c — and the conformant half, without which (c)’s split is untested: for an ' +
        'axis the retiring party publishes ITSELF, at will, the floor is the successor’s next ' +
        'major — one full breaking-change cycle of dual service, which costs the declaring party ' +
        'something to reach. (The spec-axis half of the row is prose, not a card: see the module ' +
        'note)',
      predicate: 'removal_window_meets_floor',
      args: [COMPOSE, '1.4.0', 'describe-the-corrected-window'],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title: 'The run itself: every step that was meant to succeed did (§5)',
      predicate: 'always_completes',
    },
  ],
};
