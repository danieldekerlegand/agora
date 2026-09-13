/**
 * What each encoded pressure test is *load-bearing* on — and the one edit that proves it.
 *
 * ## The problem this file exists for
 *
 * An encoding can replay green and still be a **summary**. Drop the assertion that says the
 * fiction never reaches consensus reality, keep the eleven that say the run completed, and
 * the report is indistinguishable from a real one — right up until the day the firewall
 * fails open and nothing goes red. `scenarios.test.ts` cannot catch that: it asks whether
 * every assertion the document declares held, and a document that declares the wrong
 * assertions passes it perfectly.
 *
 * So this file states, per scenario and per invariant family, **which assertions carry the
 * property koine's prose was written to test**, and holds the encoding to it from both
 * sides:
 *
 * * `carries` — the prose puts weight here, these assertion ids are what carry it, and
 *   `prose` is a substring that must still be present in koine's own document. A delta that
 *   moves in koine shows up as a failing citation rather than as an encoding that quietly
 *   drifted away from the thing it claims to replay.
 * * `guard` — the encoding asserts the family although *this* pass never tested it. It is a
 *   regression guard, cited to the spec section instead of to the prose, and it is declared
 *   rather than inferred so nobody mistakes it for a finding of the pass.
 * * `silent` — neither the prose nor the encoding puts weight here, with the reason. This is
 *   the escape hatch, so it is the one that is checked hardest: `invariants.test.ts` fails if
 *   a family declared silent turns out to have an assertion in the document after all.
 *
 * Between the three, **every** §5 assertion in every encoded document that belongs to one of
 * the four families is accounted for. An assertion nobody claimed, and a claim no assertion
 * backs, both fail.
 *
 * ## And the mutation, which is the part that cannot be argued with
 *
 * A declaration is still just prose about prose. Each scenario therefore carries one
 * `mutation`: a single-field edit to one loaded fixture — a `based_on` flipped to `same_as`,
 * a refusal turned into a 200, a cost pushed past its ceiling — that must turn the replay
 * **red at a named assertion**. That is the difference between "the document asserts the
 * firewall" and "the assertion bites": one is a claim about a file, the other is a run that
 * went red because reality moved.
 *
 * The mutations are spread across all four families on purpose (cost ×4, identity ×3,
 * egress ×3, world-scoping ×2), so no family is left proven only by declaration **somewhere**.
 *
 * Which is the suite-wide bar, and it is not the whole bar. An encoding extended past a fold
 * grows assertions in families its one mutation never drew, and those are then proven by
 * declaration again — inside that scenario — however green the suite is. So an entry may
 * declare `alsoAttacks`, and one that does is held per-family rather than suite-wide: every
 * family it carries is attacked, or is named in `unreachable` with the reason no fixture edit
 * can reach it. The two DR-7/DR-8 encodings are the first to opt in, because they are the
 * first whose declarations outgrew a single edit.
 *
 * **koine is never edited from here.** Every `prose` string below is a *read* of
 * `koine/scenarios/*.md`; the citation gate opens those files and searches them, and that is
 * the only contact this tree has with them.
 */
import type { ScenarioDocument } from '@agora/schemas';

import {
  AUDIO_GENERAL,
  AUDIO_REFKB,
  AUDIO_SPECIALIST,
  EXHAUST_MEDIASTORE,
  FINETUNE_TRAINER,
  FIREHOSE_WORLDSIM,
  FORMAT_STRESS_MEDIASTORE,
  MEDIA_TRANSFORM_MEDIASTORE,
  MULTI_AUTHORITY_ASSETSTORE,
  MULTI_AUTHORITY_MEDIASTORE,
  MULTI_AUTHORITY_REFKB,
  MULTIMODAL_SPECIALIST,
  MUTATION_MEDIASTORE,
  MUTATION_TRAINER,
  POSTURE_MEDIASTORE,
  RESUME_MEDIASTORE,
  WORLDS_TO_FABRIC_REFKB,
} from '../../fixtures/koine.ts';
import { KOINE_SCENARIOS } from './index.ts';
import { at, type Injury } from './replay.ts';

/**
 * The four properties the whole exercise is about.
 *
 * Not a re-cut of KCS §5's planes — §5 groups predicates by *where they read*, and these
 * group them by *what fails if they are missing*. `tier_resolved` sits with the egress gate
 * rather than with cost because in KFT §4.2 the tier is what the egress class **pins**; a
 * run that landed on rented compute is the gate failing, not the budget.
 */
export type Invariant =
  | 'identity-firewall'
  | 'cost-accounting'
  | 'world-scoping'
  | 'egress-license-gating';

export const INVARIANTS: readonly Invariant[] = [
  'identity-firewall',
  'cost-accounting',
  'world-scoping',
  'egress-license-gating',
];

/** Which §5 (and extension) predicates can carry each family. */
export const INVARIANT_PREDICATES: Record<Invariant, readonly string[]> = {
  'identity-firewall': ['firewall_holds', 'no_sameas_across_worlds', 'based_on_exists', 'resolves_to'],
  'cost-accounting': ['cost_within_ceiling'],
  'world-scoping': ['claim_in_world', 'source_world_is', 'analysis_attributed_to_constituent'],
  'egress-license-gating': ['refused', 'tier_resolved'],
};

/** The family a predicate belongs to, or `undefined` for one outside all four. */
export function familyOf(predicate: string): Invariant | undefined {
  return INVARIANTS.find((family) => INVARIANT_PREDICATES[family].includes(predicate));
}

/** The prose tests it, these assertions carry it, and `prose` must still be in koine's file. */
export interface Carries {
  assertions: readonly string[];
  prose: string;
  why: string;
}

/** The encoding asserts it, this pass did not test it — a regression guard, cited to the spec. */
export interface Guard {
  assertions: readonly string[];
  spec: string;
  why: string;
}

/** Neither the prose nor the encoding puts weight here. */
export interface Silent {
  silent: string;
}

export type Coverage = Carries | Guard | Silent;

export function isSilent(coverage: Coverage): coverage is Silent {
  return 'silent' in coverage;
}

/** The assertion ids a cell claims — empty for a silent one. */
export function claimedBy(coverage: Coverage): readonly string[] {
  return isSilent(coverage) ? [] : coverage.assertions;
}

/** One single-field edit to one fixture, and the assertion that must go red because of it. */
export interface Mutation {
  /** The family the edit attacks — so the mutations can be shown to cover all four. */
  family: Invariant;
  /** What the edit means in the fabric's terms, not in the fixture's. */
  breaks: string;
  /** The fixture path, as the scenario's own participant list names it. */
  fixture: string;
  injure: Injury;
  /** The assertion that must fail. Others may follow; this one is not allowed not to. */
  detectedBy: string;
}

export interface LoadBearing {
  scenario: ScenarioDocument;
  /** The koine prose this replays — the file the `prose` citations are searched in. */
  source: string;
  coverage: Record<Invariant, Coverage>;
  mutation: Mutation;
  /**
   * The rest of the mutations, for an encoding whose declaration outgrew one.
   *
   * `mutation` above is the suite-wide obligation: one edit per scenario, spread so
   * that all four families bite **somewhere**. That is the right bar while each scenario
   * carries two or three family assertions — and it stops being the right bar for an encoding
   * extended to a fold, because the families it did not happen to draw are then carrying
   * several new assertions on nothing but a declaration. koine's **DR-7/DR-8** are the record
   * of what that costs: a green over a subset nobody could see was a subset.
   *
   * So an entry that declares this is held to a stricter rule than the other ten
   * (`invariants.test.ts`): **every** family it declares non-silent is attacked by one of its
   * mutations, or is named in {@link LoadBearing.unreachable} with the reason. Opting in is
   * how the bar rises one encoding at a time instead of all of them at once.
   */
  alsoAttacks?: readonly Mutation[];
  /**
   * A family this scenario carries that **no fixture injury can reach**, and why.
   *
   * An injury is an edit to a loaded stand-in recording (`replay.ts`), so a property answered
   * by something other than a peer — the local resolver, the runner's own bookkeeping — is
   * outside what a mutation can perturb. That is a limit of the harness and not of the
   * encoding, and a declaration that cannot be attacked is worth strictly less than one that
   * can, so it is written down here rather than left to look like an omission.
   */
  unreachable?: Partial<Record<Invariant, string>>;
}

/** Every mutation an entry carries, the headline one first. */
export function mutationsOf(entry: LoadBearing): readonly Mutation[] {
  return [entry.mutation, ...(entry.alsoAttacks ?? [])];
}

/** The families an entry's mutations actually attack. */
export function attackedFamilies(entry: LoadBearing): Set<Invariant> {
  return new Set(mutationsOf(entry).map((mutation) => mutation.family));
}

const byId = (id: string): ScenarioDocument => {
  const found = KOINE_SCENARIOS.find((entry) => entry.scenario.id === id);
  if (found === undefined) throw new Error(`no encoded scenario ${id}`);
  return found.scenario;
};

export const LOAD_BEARING: readonly LoadBearing[] = [
  {
    scenario: byId('kcs:worlds-to-fabric'),
    source: 'scenarios/e2e-worlds-to-fabric.md',
    coverage: {
      'identity-firewall': {
        assertions: [
          'npc-modeled-on-the-real-figure',
          'extraction-modeled-on-the-real-figure',
          'firewall-holds-one-hop',
          'firewall-holds-through-the-anchor',
          'no-fiction-claims-in-the-consensus-answer',
        ],
        prose: 'based_on',
        why:
          'THE property of this pass. Cross-world lineage is recorded as based_on at both ' +
          'hops, no same_as path joins the fiction to the real figure or to its external ' +
          'anchor, and the consensus-reality query returns nothing from the fiction world.',
      },
      'cost-accounting': {
        silent:
          'This pass drives no granted invoke: it is KINP + KGP end to end. The only "tier" ' +
          'in its prose is KGP §7\'s *trust* tier on a record, which is not a spend one — ' +
          'asserting a ceiling here would be asserting a control plane the pass never touched.',
      },
      'world-scoping': {
        assertions: [
          'authored-claim-is-world-scoped',
          'footage-declares-its-world',
          'extraction-lands-in-the-source-world',
          'q1-answers-in-consensus-reality',
          'the-override-stays-in-its-fork',
          'the-retraction-is-world-scoped-too',
        ],
        prose: 'source_world',
        why:
          'Delta A is the load-bearing half of the firewall: the asset declares the world it ' +
          'depicts, so the extraction lands in the fiction world rather than in the baseline. ' +
          'Drop it and the firewall assertions above pass over an empty fiction world.',
      },
      'egress-license-gating': {
        assertions: [
          'the-local-only-record-never-moved',
          'the-share-alike-record-was-reported-not-swallowed',
        ],
        prose: 'egress',
        why:
          'R2 (KGP §7): the local-only shot is refused BEFORE transfer, and a licence outside ' +
          'the §7.1 default allowlist is rejected per record with a report.',
      },
    },
    mutation: {
      family: 'identity-firewall',
      breaks:
        'the identity authority reconciles the extracted entity to the real figure with ' +
        'same_as instead of based_on — the exact promotion KINP §4.5 and delta C forbid',
      fixture: WORLDS_TO_FABRIC_REFKB,
      injure: (document) => {
        at(document, 'invoke', 'resolve.reconcile', 'body', 'links', 0).relation = 'same_as';
      },
      detectedBy: 'firewall-holds-one-hop',
    },
  },

  {
    scenario: byId('kcs:media-transform'),
    source: 'scenarios/e2e-media-transform.md',
    coverage: {
      'identity-firewall': {
        silent:
          'This pass’s firewall check (Step 7) is a *world-scoping* one — analysis of a ' +
          'composite is attributed to its constituent’s world — and it mints no identity ' +
          'link at all. The firewall is therefore carried by the world-scoping row below; a ' +
          'based_on/same_as assertion here would be asserting a link no participant emitted.',
      },
      'cost-accounting': {
        assertions: ['the-score-stayed-inside-the-ceiling'],
        prose: 'spend ceiling',
        why:
          'Delta K: a grant carries a spend ceiling, and the projection AND the actual both ' +
          'have to sit under it — a route that got lucky is not a working gate.',
      },
      'world-scoping': {
        assertions: [
          'narration-depicts-no-world',
          'the-score-depicts-no-world-either',
          'the-excerpt-keeps-the-masters-world',
          'the-analysis-is-attributed-to-the-constituent',
          'the-analysis-landed-in-the-playthrough-fork',
        ],
        prose: 'source_world',
        why:
          'Delta H, both halves: a generated asset declares source_world null rather than ' +
          'staying silent, and the composite’s analysis lands in the constituent clip’s ' +
          'world rather than in one world for the whole render.',
      },
      'egress-license-gating': {
        assertions: ['the-over-ceiling-invoke-was-refused', 'the-ungranted-fetch-was-refused'],
        prose: 'fetch:asset',
        why:
          'The two boundaries this pass drives to a refusal: an invoke projecting over the ' +
          'grant ceiling, and a fetch for which no fetch:asset grant was ever issued (KCB §5).',
      },
    },
    mutation: {
      family: 'cost-accounting',
      breaks:
        'the composer bills 2400 units against a 2000-unit ceiling — spend past a grant, ' +
        'which delta K exists to make impossible',
      fixture: MEDIA_TRANSFORM_MEDIASTORE,
      injure: (document) => {
        at(document, 'invoke', 'compose', 'body', 'agora', 'cost').actual_units = 2400;
      },
      detectedBy: 'the-score-stayed-inside-the-ceiling',
    },
  },

  {
    scenario: byId('kcs:kmi-otio-roundtrip'),
    source: 'scenarios/kmi-otio-roundtrip.md',
    coverage: {
      'identity-firewall': {
        silent: 'The OTIO round-trip carries media bytes and emits no identity relation.',
      },
      'cost-accounting': {
        assertions: ['the-score-stayed-inside-the-ceiling'],
        prose: 'OTIO',
        why: 'The round-trip remains inside the media exchange grant ceiling.',
      },
      'world-scoping': {
        assertions: [
          'narration-depicts-no-world',
          'the-score-depicts-no-world-either',
          'the-excerpt-keeps-the-masters-world',
          'the-analysis-is-attributed-to-the-constituent',
          'the-analysis-landed-in-the-playthrough-fork',
        ],
        prose: 'OTIO',
        why: 'Generated OTIO output and its constituent analysis retain their declared world scope.',
      },
      'egress-license-gating': {
        assertions: ['the-over-ceiling-invoke-was-refused', 'the-ungranted-fetch-was-refused'],
        prose: 'OTIO',
        why: 'The media exchange preserves both its spend and asset-fetch boundaries.',
      },
    },
    mutation: {
      family: 'cost-accounting',
      breaks: 'the OTIO composer bills beyond its grant ceiling',
      fixture: MEDIA_TRANSFORM_MEDIASTORE,
      injure: (document) => {
        at(document, 'invoke', 'compose', 'body', 'agora', 'cost').actual_units = 2400;
      },
      detectedBy: 'the-score-stayed-inside-the-ceiling',
    },
  },

  {
    scenario: byId('kcs:finetune'),
    source: 'scenarios/e2e-finetune.md',
    coverage: {
      'identity-firewall': {
        assertions: ['the-base-model-resolves'],
        prose: 'external anchor',
        why:
          'FT-G: the base model is a KINP entity with an external anchor, not a bare string. ' +
          'The egress aggregation of §4.2/§4.3 spans the base model *entity*, so an id that ' +
          'does not resolve is a gate with nothing to read.',
      },
      'cost-accounting': {
        assertions: ['the-run-stayed-inside-its-granted-ceiling'],
        prose: 'budget_units',
        why: 'FT-E: the grant’s budget_units ceiling holds against the admitted run.',
      },
      'world-scoping': {
        assertions: ['the-weights-depict-no-world'],
        prose: 'weight asset',
        why:
          '§5.3 mints the weights as a KMI asset, and KMI delta H makes a *generated* asset ' +
          'declare source_world null explicitly — silence is what would let a downstream ' +
          'extraction default it into the baseline world.',
      },
      'egress-license-gating': {
        assertions: [
          'the-incompatible-job-never-reached-a-gpu',
          'one-local-only-record-refuses-the-cloud',
          'the-base-models-own-license-refuses-the-cloud',
          'the-run-was-pinned-to-the-local-tier',
          'the-gated-model-cannot-be-published',
          'eval-cannot-leave-the-tier',
        ],
        prose: 'local-only',
        why:
          'The pass’s key result and its three deltas: one local-only record keeps the ' +
          'whole run off rented compute (§4.2), the base model’s own licence counts too ' +
          '(FT-B), the inherited egress gates publication (FT-A) and the eval path (FT-D).',
      },
    },
    mutation: {
      family: 'egress-license-gating',
      breaks:
        'the provider accepts cloud placement for a corpus holding a local-only record — ' +
        'the §4.2 gate failing open, which is the whole finding of this pass',
      fixture: FINETUNE_TRAINER,
      injure: (document) => {
        const invoke = at(document, 'invoke');
        invoke['finetune.place.cloud'] = {
          body: {
            agora: {
              tier: 'paid-model',
              provider: 'provider',
              cost: {
                currency: 'budget_units',
                budget_units: 8000,
                projected_units: 4200,
                actual_units: 4200,
              },
            },
            run: { job: 'provider:src:job-1a2b', placement: 'single-gpu-a100-80gb' },
          },
        };
      },
      detectedBy: 'one-local-only-record-refuses-the-cloud',
    },
  },

  {
    scenario: byId('kcs:finetune-multimodal'),
    source: 'scenarios/e2e-finetune-multimodal.md',
    coverage: {
      'identity-firewall': {
        silent:
          'No identity-plane link is minted. This pass is about provider selection (FT-K) and ' +
          'egress feasibility (FT-J); the entity work it does — the LoRA and its lineage — is ' +
          'a KFT §5.4 record asserted on the media plane, and the world-scoping row carries it.',
      },
      'cost-accounting': {
        assertions: ['the-vlm-run-stayed-inside-its-ceiling'],
        spec: 'KFT §7',
        why:
          'A regression guard, NOT a finding of this pass: the prose never raises a ceiling ' +
          '(its only cost talk is FT-K, that cost cannot disambiguate two providers). Asserted ' +
          'anyway so a multimodal job cannot become the one shape where §7 goes unenforced.',
      },
      'world-scoping': {
        assertions: ['the-preview-is-a-generated-asset', 'the-lora-weights-depict-no-world'],
        prose: 'source_world',
        why:
          'Delta H on a media model: the telemetry preview and the LoRA weights are generated, ' +
          'so both declare source_world null — the same rule the text pass established, which ' +
          'is exactly what "composes with no new plane" has to mean.',
      },
      'egress-license-gating': {
        assertions: [
          'the-tie-reached-the-caller',
          'the-unpaired-corpus-was-refused',
          'the-unsatisfiable-pin-failed-loudly',
          'the-downscoped-run-stayed-local',
          'the-media-trained-model-cannot-be-published',
        ],
        prose: 'local-only',
        why:
          'FT-J: an unsatisfiable egress pin is an admission failure with a report, never a ' +
          'silent downgrade to the cloud or a silent downscope of the data — plus §5.4 ' +
          'inheritance keeping the media-trained LoRA off a shared registry.',
      },
    },
    mutation: {
      family: 'world-scoping',
      breaks:
        'the generated LoRA weights claim to depict a world — delta H’s null replaced by a ' +
        'world id, which would scope every downstream extraction from those weights into it',
      fixture: MULTIMODAL_SPECIALIST,
      injure: (document) => {
        at(document, 'fetch', 'provider:asset:blake3-7c31be', 'body').source_world =
          'worldsim:world:alderforest';
      },
      detectedBy: 'the-lora-weights-depict-no-world',
    },
  },

  {
    scenario: byId('kcs:producer-exhaust-finetune'),
    source: 'scenarios/e2e-producer-exhaust-finetune.md',
    coverage: {
      'identity-firewall': {
        assertions: [
          'a-row-that-crosses-a-world-boundary-is-based-on',
          'the-firewall-is-not-crossed-by-a-row',
        ],
        prose: 'based_on',
        why:
          'FT-I: a row’s local id links to the canonical entity with same_as *inside one ' +
          'authority*, and across a world boundary with based_on. An exhaust file is a new way ' +
          'into the fabric, and the firewall has to hold on that path like any other.',
      },
      'cost-accounting': {
        assertions: ['the-local-run-stayed-inside-its-ceiling'],
        prose: 'budget_units',
        why: 'The grant’s budget_units ceiling holds for the admitted local run (§7).',
      },
      'world-scoping': {
        assertions: ['the-exhaust-depicts-no-world'],
        prose: 'KMI asset',
        why:
          'Step 1: the exhaust blob is an ordinary KMI asset, and a generated one — so it ' +
          'declares source_world null rather than inheriting the producing world by silence.',
      },
      'egress-license-gating': {
        assertions: [
          'a-records-file-is-not-media-data',
          'an-understated-header-is-caught-at-the-fetch',
          'an-undescribed-file-is-not-gated-on-partially',
          'the-cloud-class-is-refused',
          'the-count-overrun-failed-the-run',
          'the-model-cannot-be-registered-across-the-boundary',
        ],
        prose: 'egress',
        why:
          'FT-N is the structural finding of this pass: the header must carry the egress class ' +
          'itself, because egress is a before-transfer control and inferring it from the ' +
          '(descriptive) trust tier or fetching first both defeat the gate.',
      },
    },
    mutation: {
      family: 'identity-firewall',
      breaks:
        'the exhaust adapter links a row’s local character to the in-world entity with ' +
        'same_as across a world boundary, where FT-I says based_on',
      fixture: EXHAUST_MEDIASTORE,
      injure: (document) => {
        at(document, 'invoke', 'resolve.links', 'body', 'links', 1).relation = 'same_as';
      },
      detectedBy: 'a-row-that-crosses-a-world-boundary-is-based-on',
    },
  },

  {
    scenario: byId('kcs:live-schema-mutation'),
    source: 'scenarios/e2e-live-schema-mutation.md',
    coverage: {
      'identity-firewall': {
        assertions: ['the-archival-pin-still-resolves'],
        prose: 'archival',
        why:
          'The pin is a KINP identity that still resolves years later — and resolving is all ' +
          'it does: it is not a credential, which the egress row asserts separately. One ' +
          'assertion, and it is the one family here no mutation can attack: see `unreachable` ' +
          'below, because a declaration nothing can falsify has to say so.',
      },
      'cost-accounting': {
        assertions: ['the-invocation-stayed-inside-the-ceiling'],
        prose: 'ceiling',
        why:
          'Row 3 of the pass’s own KCS table: the price the caller gated against sat inside ' +
          'its grant. V-1 is the finding that the *raise* is learned only by refusal.',
      },
      'world-scoping': {
        silent:
          'A control-plane pass end to end: it mutates a capability’s ports across a release ' +
          'cycle and never emits a claim, so there is no world for one to be scoped to. The ' +
          'world_pattern it tightens is a port’s shape key (KCB §7.1), not a claim’s world.',
      },
      'egress-license-gating': {
        assertions: [
          'the-raise-was-refused-not-billed',
          'the-v1-grant-does-not-reach-v2',
          'the-pin-is-not-a-credential',
          // F1, F2, F5 and F12 of the folded text. Every one of them is a boundary this pass
          // now drives to a refusal that the 0.4.x encoding had nothing to drive: an address
          // a consumer guessed, a call that named no major against a provider publishing two,
          // a stale quote, and a major whose removal version has been reached.
          'the-guessed-transport-id-reached-nothing',
          'the-version-free-invoke-was-refused',
          'the-stale-quote-was-refused',
          'the-retired-major-is-no-longer-served',
        ],
        prose: 'grant',
        why:
          'The grant boundary is this pass’s gate: a raise beyond the ceiling is refused ' +
          'rather than billed, a v1 grant does not carry to the v2 successor, and an archival ' +
          'pin resolves without authorising anything. Since the 0.5.x fold the same instrument ' +
          'carries four more refusals — §2.4’s guessed transport id, §4.4c(3)’s want of a ' +
          'version, §4.4d’s quote mismatch and §7.3f’s reached removal — because KCB refuses ' +
          'wherever a value could mean two things and no party is entitled to guess.',
      },
    },
    mutation: {
      family: 'cost-accounting',
      breaks:
        'the provider bills 2400 units for the invocation the subscriber gated at 2000 — ' +
        'the ceiling read as advisory rather than as a boundary',
      fixture: MUTATION_MEDIASTORE,
      injure: (document) => {
        at(document, 'invoke', 'compose', 'body', 'agora', 'cost').actual_units = 2400;
      },
      detectedBy: 'the-invocation-stayed-inside-the-ceiling',
    },
    alsoAttacks: [
      {
        family: 'egress-license-gating',
        breaks:
          'the archival pin authorises a retrain — the record read as a credential, which is ' +
          'the leak §7.4’s split exists to prevent. Seven assertions hang off this family ' +
          'since the fold, and before this edit not one of them had been shown to bite',
        fixture: MUTATION_TRAINER,
        injure: (document) => {
          const invoke = at(document, 'invoke');
          invoke['pin.retrain'] = {
            body: {
              kft_version: '0.5.0',
              job: 'provider:ent:score-critic-v2',
              authorized_by: 'provider:ent:score-critic-v1',
            },
          };
        },
        detectedBy: 'the-pin-is-not-a-credential',
      },
    ],
    unreachable: {
      'identity-firewall':
        'The only identity assertion here is `resolves_to` over Step 11’s `resolve`, and a ' +
        'resolve step is answered by the runner’s own local resolver (§6: what needs no ' +
        'authority), never by a stand-in recording. No injury reaches it, because an injury ' +
        'edits a fixture and there is no fixture in that path. The family is therefore ' +
        'carried by a declaration this harness cannot falsify — which is a fact about the ' +
        'harness worth stating, not a gap to leave looking like an oversight.',
    },
  },

  {
    scenario: byId('kcs:audio-modalities'),
    source: 'scenarios/kft-audio-modalities.md',
    coverage: {
      'identity-firewall': {
        assertions: [
          'the-voice-model-is-based-on-its-checkpoint',
          'the-sfx-lora-is-based-on-its-anchored-base',
        ],
        prose: 'lineage',
        why:
          '“Artifact typing and lineage” is one of the six things this leg says HELD, and it ' +
          'held on both bases at once: an `ext:hf:…`-anchored Apache-2.0 diffusion model and a ' +
          'community checkpoint with no Hub coordinate. The second is the load-bearing one — ' +
          '`audio-to-audio`’s typical bases are community checkpoints, so the row whose ' +
          'lineage is hardest to walk is its ORDINARY case rather than its exotic one.',
      },
      'cost-accounting': {
        assertions: ['the-caption-job-ran-inside-its-ceiling'],
        prose: 'ceiling',
        why:
          'The contrast AU-4 is made of. Job A’s sample count rides `dataset.records[]`, so ' +
          '§7’s estimate is taken from a `recordCount` and the run sits inside its grant; Job ' +
          'B’s rides an enumerated array, so the same clause prices 6,000 pairs as 12,000 ' +
          'members and refuses a run that fits. Only the half that HOLDS is asserted — the ' +
          'other is encoded and left for the fold.',
      },
      'world-scoping': {
        assertions: ['the-weights-depict-no-world'],
        spec: 'KMI delta H (§2 envelope)',
        why:
          'A regression guard, not a finding of this pass: no world appears anywhere in this ' +
          'leg, and koine’s own scope fence says no KMI clause is read differently by it. ' +
          'What has to keep holding underneath an audio run is that its generated artifacts ' +
          'say `null` rather than saying nothing — silence is what would let a voice model’s ' +
          'weights default into a world on the day one of these jobs trains inside a fork.',
      },
      'egress-license-gating': {
        assertions: [
          'job-a-resolved-exportable',
          'job-b-resolved-in-tier',
          'the-cloud-placement-was-refused-not-downgraded',
          'the-unsatisfiable-pin-failed-loudly',
          'the-out-of-slot-pairing-was-refused',
          'the-wrong-envelope-was-refused-as-re-routable',
          'the-unknown-token-was-refused-outright',
          'the-local-only-voice-model-cannot-be-published',
        ],
        prose: 'egress',
        why:
          'THE property this leg confirms. §4.2 and §4.3 were attacked directly on a corpus ' +
          'neither was written for — a mixed-class paired corpus, a non-commercial base, an ' +
          'unsatisfiable in-tier pin — and every one of them held, which is why koine’s ' +
          'verdict is that the mechanism is checked hard and the CLAIM about it is not. Eight ' +
          'assertions because the leg’s whole value is that the gate behaves; the six ' +
          'findings are all carriers and scope, and not one of them is a gate failure.',
      },
    },
    mutation: {
      family: 'egress-license-gating',
      breaks:
        'the specialist registers the voice model trained on a consented `local-only` voice ' +
        'sample — §5.4’s inheritance failing open at publication, which is the clause that ' +
        'matters most for this corpus and the one the leg says needed nothing',
      fixture: AUDIO_SPECIALIST,
      injure: (document) => {
        const invoke = at(document, 'invoke');
        invoke['registry.publish'] = {
          body: {
            registered: 'orchestrator:model:voice-convert-v1',
            registry: 'orchestrator:src:model-registry',
          },
        };
      },
      detectedBy: 'the-local-only-voice-model-cannot-be-published',
    },
    alsoAttacks: [
      {
        family: 'identity-firewall',
        breaks:
          'the identity authority promotes the lineage edge to `same_as`, which would make a ' +
          'finetuned voice model interchangeable with the community checkpoint it was trained ' +
          'from — the promotion KINP §4.5 and delta C forbid, on an audio model as on a text one',
        fixture: AUDIO_REFKB,
        injure: (document) => {
          at(document, 'invoke', 'resolve.lineage', 'body', 'links', 1).relation = 'same_as';
        },
        detectedBy: 'the-voice-model-is-based-on-its-checkpoint',
      },
      {
        family: 'cost-accounting',
        breaks:
          'the caption job bills 312,000 gpu-seconds against a 240,000 ceiling — the row that ' +
          'walks almost clean pricing past its grant, which is what AU-4 would look like if ' +
          'it reached `text-to-audio` too',
        fixture: AUDIO_GENERAL,
        injure: (document) => {
          at(document, 'invoke', 'finetune.job-a', 'body', 'agora', 'cost').actual_units = 312_000;
        },
        detectedBy: 'the-caption-job-ran-inside-its-ceiling',
      },
      {
        family: 'world-scoping',
        breaks:
          'the voice model’s weights declare a world they were never trained inside, which is ' +
          'delta H failing in the direction that matters: a generated artifact that claims to ' +
          'depict something puts its analysis into that world',
        fixture: AUDIO_SPECIALIST,
        injure: (document) => {
          at(document, 'fetch', 'provider:asset:blake3-vc9a11', 'body').source_world =
            'worldsim:world:alderforest';
        },
        detectedBy: 'the-weights-depict-no-world',
      },
    ],
  },

  {
    scenario: byId('kcs:format-stress'),
    source: 'scenarios/kcs-format-stress.md',
    coverage: {
      'identity-firewall': {
        assertions: ['an-assertion-can-name-a-resolved-id'],
        prose: 'based_on_exists',
        why:
          'Delta M is the whole point: before it, based_on_exists( ??? , napoleon-i ) could ' +
          'not name the id a previous step produced. The assertion here IS the delta.',
      },
      'cost-accounting': {
        assertions: ['cost-still-expresses'],
        prose: 'cost_within_ceiling',
        why:
          'The format stress re-checks that §5’s control-plane predicates still express the ' +
          'positive path once deltas M/N/O/P are folded in.',
      },
      'world-scoping': {
        assertions: ['an-assertion-can-name-a-minted-id', 'source-world-still-expresses'],
        prose: 'source_world_is',
        why:
          'Delta M again, on the knowledge and media planes: an assertion names the claim a ' +
          'previous step minted, and source_world_is still expresses the ingest invariant.',
      },
      'egress-license-gating': {
        assertions: ['the-unauthorized-fetch-was-refused', 'the-over-ceiling-invoke-was-refused'],
        prose: 'grant',
        why:
          'Delta O: an ungranted fetch and an over-ceiling invoke must be *expected* to be ' +
          'rejected and asserted refused — before it, a scenario could only express success.',
      },
    },
    mutation: {
      family: 'egress-license-gating',
      breaks:
        'the ungranted fetch is served instead of refused — delta O’s refusal turned back ' +
        'into the success-only world the delta was written to end',
      fixture: FORMAT_STRESS_MEDIASTORE,
      injure: (document) => {
        const fetch = at(document, 'fetch');
        fetch['mediastore:asset:blake3-deadbe'] = {
          body: {
            kmi_version: '0.3.2',
            id: 'mediastore:asset:blake3-deadbe',
            media_type: 'video/mp4',
            bytes: 1024,
            source_world: null,
            attaches_to: [],
          },
        };
      },
      detectedBy: 'the-unauthorized-fetch-was-refused',
    },
  },

  {
    scenario: byId('kcs:multi-authority'),
    source: 'scenarios/e2e-multi-authority.md',
    coverage: {
      'identity-firewall': {
        assertions: [
          'domain-a-recorded-the-firewall-as-based-on',
          'the-second-authority-emitted-based-on-instead',
        ],
        prose: 'based_on',
        why:
          'Both authorities now, which is what KINP 0.4.0 changed. The first is the half that ' +
          'always held — cross-world lineage recorded as based_on by the authority that HAS ' +
          'both operands, the e2e-worlds-to-fabric deployment re-run under federation as a ' +
          'regression guard. The second is MA-2’s fold: §4.5 gained a FOURTH branch, ' +
          'fail-closed on a missing operand rather than on low confidence, so the authority ' +
          'that cannot resolve the candidate’s world emits based_on and queues instead of ' +
          'falling through to same_as. The branch itself is asserted by a console extension ' +
          '(`no_sameas_on_unresolvable_operand`), since §5 has no way to say WHY a relation ' +
          'was chosen; this cell carries the edge it produced.',
      },
      'cost-accounting': {
        silent:
          'MA-6 is an AUTHORIZATION break, not a spend one: no clause says whose token a ' +
          'provider honors across a domain edge, and the prose is explicit that §5 does not ' +
          'say whether `budget_units` denominates the same quantity in two governance ' +
          'domains. A ceiling assertion here would be asserting a cross-domain unit koine ' +
          'states is undefined — so the refusal is carried by the egress row below, where ' +
          'the fail-closed property actually lives.',
      },
      'world-scoping': {
        assertions: [
          'domain-bs-claim-stayed-in-domain-bs-world',
          'the-replicated-asset-still-declares-its-world',
        ],
        prose: 'consensus-reality',
        why:
          'The pass’s own world break was MA-4 — two authorities means two default consensus ' +
          'realities — and KINP 0.4.0 folded it: §5 states that each authority’s ' +
          '…:world:consensus-reality is its own, that a consumer MUST NOT infer identity from ' +
          'the local part, and MUST NOT rewrite either into the other. So domain B’s claim is ' +
          'asserted to have stayed stamped in domain B’s world, which is the observable half ' +
          'of the no-rewrite rule and the reason its hash differs. The alignment relation ' +
          'itself needs the §4.2 vocabulary §5 does not have and is carried by two console ' +
          'extensions. The second assertion is the older regression guard: replication is the ' +
          'operation most likely to lose an envelope field, and a copy that changed the world ' +
          'it depicts would break the firewall from the media side.',
      },
      'egress-license-gating': {
        assertions: [
          'the-local-only-asset-never-left-domain-a',
          'the-ungoverned-copy-was-refused-outright',
          'the-cross-domain-grant-was-not-honoured',
          'the-corrupted-replication-was-refused-outright',
        ],
        prose: 'egress',
        why:
          'Four refusals at a domain edge, and the second is the one KMI 0.3.5 made possible. ' +
          '§7.1(e)’s OUTBOUND leg always worked; what MA-5 found was that a second holder had ' +
          'nothing to decide with, so one legitimate fetch plus (b)’s MAY-retain ended the ' +
          'originating domain’s control permanently. §2’s optional license/egress pair is the ' +
          'operand, and (e)’s third bullet is the case it does NOT cover: bytes held without ' +
          'the policy fail closed rather than travelling under the holder’s own reading. Which ' +
          'clause each refusal rests on needs a vocabulary §5 lacks and is carried by console ' +
          'extensions beside these; §5’s own word for all four is the same, and it is `refused`. ' +
          'The remaining two are §5’s grant boundary (a token from another governance domain is ' +
          'not honoured) and §7.1(c)’s verify-and-reject.',
      },
    },
    mutation: {
      family: 'identity-firewall',
      breaks:
        'the authority that has both operands promotes the cross-world lineage edge to ' +
        'same_as — the firewall failing open on the ONE domain that could still see it, ' +
        'which is what makes MA-2’s absence on the second authority survivable today',
      fixture: MULTI_AUTHORITY_REFKB,
      injure: (document) => {
        at(document, 'invoke', 'resolve.reconcile', 'body', 'links', 0).relation = 'same_as';
      },
      detectedBy: 'domain-a-recorded-the-firewall-as-based-on',
    },
    alsoAttacks: [
      {
        family: 'egress-license-gating',
        breaks:
          'the asset whose own §2 envelope says egress=local-only is SERVED across the ' +
          'authority-domain boundary — §7.1(e)’s outbound leg failing open at the one hop ' +
          'that holds both the bytes and the policy, which is the hop no downstream party ' +
          'can audit after the fact',
        fixture: MULTI_AUTHORITY_MEDIASTORE,
        injure: (document) => {
          const fetch = at(document, 'fetch');
          fetch['mediastore:asset:blake3-9f4e21'] = {
            body: {
              assets: [
                {
                  kmi_version: '0.3.5',
                  id: 'mediastore:asset:blake3-9f4e21',
                  media_type: 'audio/wav',
                  bytes: 1411200,
                  source_world: 'worldsim:world:alderforest',
                  attaches_to: [],
                  license: 'CC-BY-4.0',
                  egress: 'local-only',
                },
              ],
            },
          };
        },
        detectedBy: 'the-local-only-asset-never-left-domain-a',
      },
      {
        family: 'world-scoping',
        breaks:
          'the replicated copy declares a different world than the original — replication ' +
          'rewriting which world the bytes DEPICT, which breaks the identity firewall from ' +
          'the media side and does it in the one operation (§7.1a/c/d) that touches an ' +
          'envelope on its way between two authority domains',
        fixture: MULTI_AUTHORITY_ASSETSTORE,
        injure: (document) => {
          at(
            document,
            'fetch',
            'mediastore:asset:blake3-a1b2c3',
            'body',
            'assets',
            0,
          ).source_world = 'archivekb:world:consensus-reality';
        },
        detectedBy: 'the-replicated-asset-still-declares-its-world',
      },
    ],
  },

  {
    scenario: byId('kcs:resume-checkpoint'),
    source: 'scenarios/kft-resume-checkpoint.md',
    coverage: {
      'identity-firewall': {
        assertions: [
          'the-sequential-lora-is-based-on-the-first-finetune',
          'the-chain-walks-through-to-the-external-base',
        ],
        prose: 'based_on',
        why:
          'Step 1 is the half of §11.3 that HELD, and the leg exercises it first on purpose ' +
          'so the pass is not a search for a break it already knew it would find. A ' +
          'finetuned model is a KINP model entity, so the warm start needs no new surface ' +
          'and the chain stays walkable in both directions to the external base.',
      },
      'cost-accounting': {
        assertions: ['the-continuation-was-priced-on-the-remainder'],
        prose: 'remainder',
        why:
          'FT-V: the 0.5.0 estimate resolved cardinality and priced the full 9,000 steps, so ' +
          'the two available outcomes were a refusal for work that would not be done or a ' +
          're-issued ceiling authorizing one training twice. §7 now prices the remainder, ' +
          'and this is the assertion that the number on the wire is the smaller one.',
      },
      'world-scoping': {
        assertions: ['the-checkpoint-depicts-no-world'],
        spec: 'KMI delta H (§2 envelope)',
        why:
          'A regression guard, not a finding of this pass: the leg says nothing about worlds, ' +
          'and FT-R is explicit that a checkpoint is already unambiguously a KMI asset. What ' +
          'has to keep holding underneath the fold is that a GENERATED artifact states null ' +
          'rather than stating nothing, because silence is what lets a resumed run default ' +
          'its artifacts into a world.',
      },
      'egress-license-gating': {
        assertions: [
          'the-out-of-slot-ref-was-refused',
          'the-checkpoint-as-corpus-was-refused',
          'the-continuation-resolved-in-tier',
        ],
        prose: 'effective egress',
        why:
          'FT-S in both directions: the two §3.4 slot rules refuse rather than execute a run ' +
          'whose resume ref no normative clause reads, and §4.2 now takes the effective ' +
          'egress over {data ∪ base ∪ resume.checkpoint} so the continued run stays pinned ' +
          'in-tier instead of shipping a local-only corpus’s weights to a rented GPU.',
      },
    },
    mutation: {
      family: 'world-scoping',
      breaks:
        'the checkpoint envelope claims to depict the world its corpus came from instead of ' +
        'declaring itself generated — KMI delta H’s distinction between stated-null and ' +
        'silent, on the artifact FT-R exists to make nameable',
      fixture: RESUME_MEDIASTORE,
      injure: (document) => {
        at(document, 'fetch', 'orchestrator:asset:blake3-ck40', 'body').source_world =
          'worldsim:world:alderforest';
      },
      detectedBy: 'the-checkpoint-depicts-no-world',
    },
  },

  {
    scenario: byId('kcs:subscription-firehose'),
    source: 'scenarios/kcb-subscription-firehose.md',
    coverage: {
      'identity-firewall': {
        silent:
          'This leg mints no identity link at all: it is a delivery-rate behaviour test over ' +
          'one world, one producer and one subscriber, and koine’s own re-ratification table ' +
          'records KINP as unmoved and KGP as untouched-with-one-confirmation. A based_on or ' +
          'same_as assertion here would be asserting an edge no participant emitted.',
      },
      'cost-accounting': {
        assertions: ['the-stream-was-metered-at-delivery'],
        prose: 'budget_units',
        why:
          'BP-2 is that the ceiling had no operand and no evaluation point — the stream ran ' +
          'four hours, delivered 3.4 TB, and the grant still read 50,000 remaining. §4.2e ' +
          'supplies both, so this assertion is the difference between a decorative ceiling ' +
          'and a meter that moves.',
      },
      'world-scoping': {
        assertions: ['the-merged-claims-stay-in-the-streamed-world'],
        prose: 'per-world',
        why:
          'Step 8’s first hold, and the reason the fold could be additive: the payload layer ' +
          'is rate-safe by construction, so coalescing, batching, re-ordering and resuming ' +
          'move no claim id and change no merge outcome. A claim that changed world under ' +
          'adaptation would mean the adaptation was not lossless after all.',
      },
      'egress-license-gating': {
        assertions: ['the-cas-holder-refused-on-its-own-bound'],
        prose: 'fetch:asset',
        why:
          'BP-4: delta L’s lazy fetch amplified the stream onto a third participant that was ' +
          'party to neither binding, at a rate set by two parties that were not it, through ' +
          'a boolean grant with no rate dimension. §4.2f makes the holder’s limit a refusal, ' +
          'and a bound that has never refused anything is a number in a manifest.',
      },
    },
    mutation: {
      family: 'cost-accounting',
      breaks:
        'the producer meters a delivery past the subscription’s ceiling — BP-2’s inert ' +
        'grant, restored: the meter that §4.2e made move is what has to catch it',
      fixture: FIREHOSE_WORLDSIM,
      injure: (document) => {
        // KCS §9(b)'s `spend`, denominated (§9c) — an amount with no unit is not evidence
        // at all, so an injury that stripped the unit would prove nothing about the meter.
        at(document, 'subscribe', 'worldsim:world:alderforest', 'frames', 4).spend = {
          budget_units: 60_000,
          unit: 'worldsim:credit',
        };
      },
      detectedBy: 'the-stream-was-metered-at-delivery',
    },
  },

  {
    scenario: byId('kcs:cross-owner-posture'),
    source: 'scenarios/kcb-cross-owner-posture.md',
    coverage: {
      'identity-firewall': {
        silent:
          'Every finding here is a two-owner finding about permanence and visibility, and ' +
          'koine’s own scope fence says KINP is unmoved and that Steps 5 and 6 are the record ' +
          'of testing for a fold into it and finding none. No entity is reconciled, no ' +
          'lineage edge is minted, and an identity assertion would be about a link nobody sent.',
      },
      'cost-accounting': {
        assertions: ['the-analysis-stayed-inside-the-ceiling'],
        prose: 'budget_units',
        why:
          '"What held": §5’s grant and ceiling are correct and untouched, and every finding ' +
          'is about the axis §5 does not cover. This is load-bearing rather than incidental ' +
          'because §4.3e’s chain rule is explicitly MODELLED on §5’s — money propagates ' +
          'because the credential propagates, and the posture had to be made to do the same.',
      },
      'world-scoping': {
        assertions: ['the-capture-declares-the-world-it-depicts'],
        spec: 'KMI delta H (§2 envelope)',
        why:
          'A regression guard, not a finding of this pass. The leg is about what an ' +
          'invocation does that cannot be undone; what has to keep holding underneath it is ' +
          'that the bytes crossing the ownership line still say which world they depict, ' +
          'since Step 6 turns on the serving participant gating them in its own domain.',
      },
      'egress-license-gating': {
        assertions: ['the-out-of-envelope-job-was-refused', 'the-mandatory-gate-still-refused'],
        prose: 'refused-policy',
        why:
          'The two refusals the leg needs to be unilateral: Step 5’s graded KFT refusal, ' +
          'which held and needed no new vocabulary, and AP-8’s floor — the most permissive ' +
          'posture in any vocabulary must not read as licence to skip KGP §7, KCB §5 or ' +
          'KFT §4/§8.1, and unstated that is the first thing an implementation optimizes away.',
      },
    },
    mutation: {
      family: 'egress-license-gating',
      breaks:
        'the serving store honours a posture as licence to skip its own mandatory gate and ' +
        'ships the local-only capture — AP-8 exactly, which is the floor everything else in ' +
        '§4.3 only holds on top of',
      fixture: POSTURE_MEDIASTORE,
      injure: (document) => {
        const fetch = at(document, 'fetch');
        fetch['worldsim:asset:blake3-a2b002'] = {
          body: {
            kmi_version: '0.3.4',
            id: 'worldsim:asset:blake3-a2b002',
            media_type: 'video/mp4',
            bytes: 118743040,
            source_world: 'worldsim:world:alderforest',
            attaches_to: [],
          },
        };
      },
      detectedBy: 'the-mandatory-gate-still-refused',
    },
  },
];

/** The load-bearing declaration for one encoded scenario, or `undefined`. */
export function loadBearingOf(id: string): LoadBearing | undefined {
  return LOAD_BEARING.find((entry) => entry.scenario.id === id);
}
