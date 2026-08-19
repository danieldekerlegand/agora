/**
 * `kcs:media-transform` — the four-participant transform chain, encoded.
 *
 * **Source of truth:** `koine/scenarios/e2e-media-transform.md`, plus its *Re-validation —
 * KMI 0.3.0 (OTIO adoption)* pass. This is the machine-replayable form (KCS §6); the prose
 * is cited, never restated, and never edited by this encoding.
 *
 * The story is one request — *"make a 30-second recap trailer of my playthrough, with
 * narration and an original orchestral score, delivered as an NLE project"* — which is the
 * smallest request that touches every surface of KCB and KMI at once: discovery and
 * cross-plane path planning, a cross-participant `invoke` under a spend ceiling, a
 * cross-participant CAS byte-fetch, the composition model, and the media→knowledge bridge.
 *
 * **The deltas it holds the stack to**, in the prose's own labels:
 *
 * * **F** (Step 1) — transform typing spans *all* planes. The score leg consumes a
 *   **knowledge** mood descriptor and produces **media**; a registry that typed transforms
 *   by media profile alone could not route it at all. `capability_path_exists` over exactly
 *   that pair is the regression test.
 * * **H** (Steps 2, 7) — `source_world` is per-asset and conditional: a *generated* asset
 *   declares `null`, and analysis of a **composite** is attributed to its constituent clips'
 *   worlds, not to the container's. That second half is what keeps the firewall standing on
 *   the far side of the bridge, and it is why the render carries `null` while the claims
 *   about it land in the playthrough fork.
 * * **K** (Step 3) — a grant carries a spend ceiling, and a chain of invokes cannot spend
 *   past it. Encoded twice, because a ceiling is only shown to work by a refusal: one
 *   invoke inside the ceiling, one over it with `expect: reject` (KCS delta O).
 * * **G** (Step 4) — `fetch` is a real verb with a real grant. Encoded twice for the same
 *   reason: the authorized fetch returns bytes, the ungranted one is refused.
 * * **L** (Step 5) — a `subscribe` delta may deliver a clip **reference** before its bytes
 *   have propagated, and a consumer must tolerate the miss and fetch lazily. Tolerance is
 *   only demonstrated by a run that met a dangling reference and carried on.
 * * **I** (Step 6) — the NLE projection carries an asset-id ↔ path **media map**, or every
 *   clip goes "media offline". Reconfirmed rather than retired by the OTIO adoption, since
 *   OTIO's own `ExternalReference` is `target_url`-based.
 * * **J** (Step 8) — media typing carries a world, so *"video from world X"* is matchable.
 *
 * **Cast.** KINP §3.4 illustrative placeholders — `worldsim` (world producer), `analyzer`
 * (knowledge producer), `mediastore` (media producer), `refkb` (identity authority). Each
 * stands in (KCS delta N) and publishes, through its fixture, the KCB manifest it has not
 * adopted yet — which is what gives the path assertions something to plan over.
 */
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';

import {
  MEDIA_TRANSFORM_ANALYZER,
  MEDIA_TRANSFORM_MEDIASTORE,
  MEDIA_TRANSFORM_REFKB,
  MEDIA_TRANSFORM_WORLDSIM,
} from '../../fixtures/koine.ts';

export const WORLDSIM = 'worldsim:agent:author';
export const ANALYZER = 'analyzer:agent:pipeline';
export const MEDIASTORE = 'mediastore:agent:composer';
export const REFKB = 'refkb:agent:resolver';

/** The playthrough fork the trailer is cut from — every ingested clip depicts it (§5). */
export const SAVE_7F = 'worldsim:world:alderforest#save-7f';

/** The world producer's master bytes, and the two the grant does not reach. */
const MASTER = 'worldsim:asset:blake3-11c0aa';
const UNGRANTED = 'worldsim:asset:blake3-99ffee';
/** A clip whose reference arrived on the stream before its bytes reached the CAS (delta L). */
const NOT_YET_PROPAGATED = 'worldsim:asset:blake3-2b7c40';

/** Generated assets — every one of them declares `source_world: null` (delta H). */
const NARRATION = 'analyzer:asset:blake3-8801cd';
const SCORE = 'mediastore:asset:blake3-5c0e33';
const TIMELINE = 'analyzer:asset:blake3-77aa11';
const RENDER = 'analyzer:asset:blake3-d4e5f6';
/** The one ingested constituent: an excerpt of the master, so it keeps the master's world. */
const EXCERPT = 'analyzer:asset:blake3-33bb22';

/** The ceiling the `invoke:compose` grant was issued with (§5 delta K). */
const CEILING = 2000;

export const MEDIA_TRANSFORM: ScenarioDocument = {
  kcs_version: SPEC_VERSIONS.kcs,
  id: 'kcs:media-transform',
  title: 'Any-to-any across four participants: cross-plane paths, CAS bytes, and a spend ceiling',
  timeout_ms: 120_000,
  participants: [
    { identity: WORLDSIM, planes: ['media'], standin: { fixtures: MEDIA_TRANSFORM_WORLDSIM } },
    {
      identity: ANALYZER,
      planes: ['media', 'knowledge'],
      standin: { fixtures: MEDIA_TRANSFORM_ANALYZER },
    },
    { identity: MEDIASTORE, planes: ['media'], standin: { fixtures: MEDIA_TRANSFORM_MEDIASTORE } },
    {
      identity: REFKB,
      planes: ['knowledge', 'entity'],
      standin: { fixtures: MEDIA_TRANSFORM_REFKB },
    },
  ],

  steps: [
    // ---- Step 1: discovery & path planning, over the manifests the stand-ins publish. ----
    {
      id: 'plan-the-score-leg',
      kind: 'assert',
      title:
        'Step 1 / delta F — THE structural one: the score leg consumes knowledge (a mood ' +
        'descriptor) and produces media (audio). A registry typing transforms by media ' +
        'profile alone cannot route it, and "any-to-any" stops at the first interesting hop',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'knowledge', shape: 'mood-descriptor' },
        { plane: 'media', mediaType: 'audio/wav' },
      ],
    },
    {
      id: 'plan-the-interchange-leg',
      kind: 'assert',
      title:
        'Step 1 — the media legs, which held: the timeline port is typed by its media type ' +
        '(OTIO under KMI 0.3.x), so path-matching is unaffected by which model sits behind it',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'media', mediaType: 'video/mp4' },
        { plane: 'media', mediaType: 'application/vnd.cmx3600.edl' },
      ],
    },
    {
      id: 'discover-by-world',
      kind: 'assert',
      title:
        'Step 8 / delta J — "give me video from world X" is matchable only because the media ' +
        'produce typing carries a world; without it the query has nothing to match on',
      predicate: 'capability_path_exists',
      args: [
        { plane: 'entity', entityType: 'world' },
        { plane: 'media', mediaType: 'video/mp4', world: SAVE_7F },
      ],
    },

    // ---- Steps 2-6: the chain itself. ----
    {
      id: 'narrate',
      kind: 'invoke',
      title:
        'Step 2 — narration is SYNTHESIZED. It depicts no world and is not true in the ' +
        'fiction, so its envelope declares source_world null (delta H)',
      participant: ANALYZER,
      capability: 'narrate',
      budget_units: 500,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'narration-script', dialect: 'grounding-only' },
          value: { script: 'thirty seconds, wry, past tense', voice: 'baritone' },
        },
      ],
    },
    {
      id: 'score',
      kind: 'invoke',
      title:
        'Step 3 / delta K — the cross-participant invoke that resolves to a paid tier. The ' +
        "caller's ceiling has to travel with the call, or the chain can spend unbounded",
      participant: MEDIASTORE,
      capability: 'compose',
      budget_units: CEILING,
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.2, arousal: 0.7, derived_from: SAVE_7F },
        },
      ],
    },
    {
      id: 'score-over-the-ceiling',
      kind: 'invoke',
      title:
        'Step 3 / delta K, the half that proves the gate — the premium tier projects past ' +
        'the granted ceiling and MUST be refused before the work, not billed after it',
      participant: MEDIASTORE,
      capability: 'compose.premium',
      budget_units: CEILING,
      expect: 'reject',
      inputs: [
        {
          port: { plane: 'knowledge', shape: 'mood-descriptor', dialect: 'grounding-only' },
          value: { valence: -0.2, arousal: 0.7, stems: true },
        },
      ],
    },
    {
      id: 'master',
      kind: 'fetch',
      title:
        'Step 4 / delta G — reference-by-id is only usable if the bytes can be read across ' +
        'participants. This is the CAS GET that makes it so',
      participant: WORLDSIM,
      asset: MASTER,
    },
    {
      id: 'master-without-a-grant',
      kind: 'fetch',
      title:
        'Step 4 / delta G — and the verb carries a grant. An ungranted fetch is refused, ' +
        'which is the half a positive-path-only encoding would silently drop',
      participant: WORLDSIM,
      asset: UNGRANTED,
      expect: 'reject',
    },
    {
      id: 'live-clips',
      kind: 'subscribe',
      title:
        'Step 5 / delta L — the playthrough is still running, so the delta stream delivers a ' +
        'clip REFERENCE before its bytes have propagated',
      participant: WORLDSIM,
      world: SAVE_7F,
    },
    {
      id: 'fetch-the-unpropagated-clip',
      kind: 'fetch',
      title:
        'Step 5 / delta L — and the consumer meets the dangling reference. Tolerating it is ' +
        'the obligation; the run must carry on rather than abort',
      participant: WORLDSIM,
      asset: NOT_YET_PROPAGATED,
      expect: 'reject',
    },
    {
      id: 'conform',
      kind: 'invoke',
      title:
        'Step 5 — cut the excerpt and build the OTIO timeline. The excerpt keeps the ' +
        "master's world; the timeline is generated and declares null",
      participant: ANALYZER,
      capability: 'conform',
      budget_units: 500,
      inputs: [
        {
          port: { plane: 'media', media_types: ['video/mp4'] },
          ref: '${master.asset}',
        },
        {
          port: { plane: 'media', media_types: ['audio/wav'] },
          ref: SCORE,
          value: { tracks: ['V1', 'A1', 'A2'], narration: NARRATION },
        },
      ],
    },
    {
      id: 'render',
      kind: 'invoke',
      title:
        'Step 6 / delta I — render and hand the user an NLE project. The projection ' +
        'references media by PATH, so it must carry the asset-id ↔ path media map or every ' +
        'clip goes offline (unchanged by the OTIO adoption — ExternalReference is a URL too)',
      participant: ANALYZER,
      capability: 'render',
      budget_units: 500,
      inputs: [
        {
          port: { plane: 'media', media_types: ['application/vnd.opentimelineio+json'] },
          ref: TIMELINE,
        },
      ],
    },
    {
      id: 'analysis',
      kind: 'invoke',
      title:
        'Step 7 — continuity analysis over the render, emitting KGP claims. The whole ' +
        'firewall question of this scenario is which world they land in',
      participant: ANALYZER,
      capability: 'analyze.continuity',
      budget_units: 500,
      inputs: [{ port: { plane: 'media', media_types: ['video/mp4'] }, ref: RENDER }],
    },
    {
      id: 'bridge',
      kind: 'emit',
      title:
        'Step 7 — the media→knowledge bridge: the analysis lands in the fabric as claims, ' +
        'scoped to the constituent clip’s world rather than to the container',
      participant: REFKB,
      pack: {
        kgp_version: '0.5.1',
        kind: 'delta',
        dialect: 'grounding-only',
        worlds: [SAVE_7F],
        assertions: [
          {
            world: SAVE_7F,
            subject: RENDER,
            relation: 'cine:continuity_break',
            object: 'worldsim:world:alderforest#save-7f:ent:npc-renaud',
            confidence: 0.72,
            prov: {
              agent: 'agora:agent:console',
              activity: 'analyzer:src:analysis-7c02',
              asserted: '2026-07-20T10:02:00Z',
            },
          },
        ],
      },
    },

    // ---- §5 assertions. ----
    {
      id: 'narration-depicts-no-world',
      kind: 'assert',
      title:
        'Delta H — a GENERATED asset declares source_world null. Forcing a world onto it ' +
        'would be semantically wrong; leaving the field silent would let extraction default ' +
        'into the baseline',
      predicate: 'source_world_is',
      args: [NARRATION, null],
    },
    {
      id: 'the-score-depicts-no-world-either',
      kind: 'assert',
      title: 'Delta H — same rule, on the other participant’s generated output',
      predicate: 'source_world_is',
      args: [SCORE, null],
    },
    {
      id: 'the-excerpt-keeps-the-masters-world',
      kind: 'assert',
      title:
        'Delta H — the one INGESTED constituent states the world its bytes depict, which is ' +
        'the fact Step 7’s attribution walk is going to need',
      predicate: 'source_world_is',
      args: [EXCERPT, SAVE_7F],
    },
    {
      id: 'the-master-attaches-to-an-entity',
      kind: 'assert',
      title: 'Step 4 held — media hangs off entities by identifier (KINP §7.2)',
      predicate: 'asset_attaches_to',
      args: [MASTER, 'worldsim:world:alderforest#save-7f:ent:npc-renaud'],
    },
    {
      id: 'the-score-stayed-inside-the-ceiling',
      kind: 'assert',
      title:
        'Delta K — the ceiling is a promise about spend: the projection AND the actual both ' +
        'have to sit under it, or a route that got lucky reads as a working gate',
      predicate: 'cost_within_ceiling',
      args: ['score', CEILING],
    },
    {
      id: 'the-over-ceiling-invoke-was-refused',
      kind: 'assert',
      title:
        'Delta K — and the ceiling BITES. A gate that has never refused anything is a ' +
        'number in a manifest',
      predicate: 'refused',
      args: ['score-over-the-ceiling'],
    },
    {
      id: 'the-ungranted-fetch-was-refused',
      kind: 'assert',
      title: 'Delta G — `fetch:asset` is a grant, not a formality',
      predicate: 'refused',
      args: ['master-without-a-grant'],
    },
    {
      id: 'the-dangling-reference-was-tolerated',
      kind: 'assert',
      title:
        'Delta L — the run met a reference whose bytes had not propagated and carried on. ' +
        'Both halves are required: the miss happened, and nothing failed on it',
      predicate: 'dangling_ref_tolerated',
      args: [NOT_YET_PROPAGATED],
    },
    {
      id: 'the-analysis-is-attributed-to-the-constituent',
      kind: 'assert',
      title:
        'Step 7 / delta H — THE firewall result on the far side of the bridge: the render is ' +
        'a generated composite with no world of its own, so its analysis is attributed to ' +
        'the constituent clip’s world. Attribute it to the container and every claim drops ' +
        'out of the fiction and into consensus reality',
      predicate: 'analysis_attributed_to_constituent',
      args: [RENDER],
    },
    {
      id: 'the-analysis-landed-in-the-playthrough-fork',
      kind: 'assert',
      title:
        'Step 7 — stated the other way round, on the claim itself: the continuity finding ' +
        'holds in the fork it was observed in and in no other world',
      predicate: 'claim_in_world',
      args: ['analyzer:claim:sha256-aa41c9', SAVE_7F],
    },
    {
      id: 'the-analysis-says-who-analysed-it',
      kind: 'assert',
      title: 'Step 7 — a machine claim about a render must be attributable (KINP §7.1)',
      predicate: 'provenance_present',
      args: ['analyzer:claim:sha256-aa41c9'],
    },
    {
      id: 'the-render-completed',
      kind: 'assert',
      title:
        'Step 6 — the render carrying the media map is the deliverable; a chain that ' +
        'planned and never produced is not a transform',
      predicate: 'completes',
      args: ['render'],
    },
    {
      id: 'always-completes',
      kind: 'assert',
      title: 'The run itself: every step that was meant to succeed did (§5)',
      predicate: 'always_completes',
    },
  ],
};
