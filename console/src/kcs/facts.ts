/**
 * Reading the data planes off the wire — what an observation *saw*, in KGP/KMI/KINP terms.
 *
 * KCS §7 Q2 is the reason this module exists. Model output varies run to run, so a
 * scenario must assert *structure and invariants* — which world a claim landed in, which
 * entities an asset attaches to, whether a `same_as` crossed a world boundary — never the
 * generated text. Assertions therefore read these extracted facts (§5), and nothing in
 * here comes from prose: a fact is only recorded when the peer stated it in a KGP/KMI/KINP
 * shape, so a provider that says the right thing in English still fails the assertion.
 *
 * Two rules keep the extraction honest:
 *
 * 1. **Absence is `undefined`, not a default.** A `source_world` the envelope never stated
 *    is not `null` — `null` is the *positive* claim "this asset depicts no world" (KMI
 *    delta H). Collapsing the two would let an ingested asset that forgot its world pass
 *    `source_world_is(asset, null)`.
 * 2. **Ids only, never bytes.** Everything here is a summary the observation log can hold
 *    (KMI §7): the payload lives at its provider, addressed by id.
 */
import { isJsonObject, worldOf, type Json, type JsonObject } from '@agora/schemas';

import { strings } from './json.ts';

/**
 * KINP's reserved equivalence/lifecycle relations (§4.2/§4.3) plus KMI's asset-lineage
 * set (§3). A claim using one of these is *also* a link: it says how two ids relate,
 * which is what the firewall assertions traverse.
 */
export const LINK_RELATIONS: readonly string[] = [
  'same_as',
  'based_on',
  'part_of',
  'instance_of',
  'retracts',
  'supersedes',
  'media:derived_from',
  'media:variant_of',
  'media:excerpt_of',
  'media:perceptual_match',
  // KINP 0.4.0's **one new core relation** (§4.2, MA-4), over two WORLD ids rather than two
  // entities. It is read as a link because it is one — an ordinary §7.1 assertion carrying
  // confidence, provenance and time — and because a relation nobody reads as an edge cannot
  // be shown to have stayed on its own side of §4.3's firewall.
  'world_aligns_with',
];

/** The subset that records one asset being made from another (KMI §3, §5 attribution). */
export const LINEAGE_RELATIONS: readonly string[] = [
  'media:derived_from',
  'media:variant_of',
  'media:excerpt_of',
];

/** One KGP assertion as observed (KINP §7.1 envelope, summarised). */
export interface ObservedClaim {
  /** The content-addressed claim id, when the producer stated one (KGP §3). */
  id?: string | undefined;
  /** The world it holds in. `undefined` when the producer stated none — never assumed. */
  world?: string | undefined;
  relation: string;
  subject: string;
  object?: string | undefined;
  confidence?: number | undefined;
  /** The W3C-PROV block, when present. `provenance_present` is about exactly this. */
  prov?: JsonObject | undefined;
}

/** One KMI asset envelope as observed (KMI §2 / KINP §7.2, summarised). */
export interface ObservedAsset {
  id: string;
  media_type?: string | undefined;
  bytes?: number | undefined;
  /** `null` = generated, depicts no world (delta H). `undefined` = the envelope was silent. */
  source_world?: string | null | undefined;
  attaches_to: string[];
  /** Assets this one was made from — `excerpt.source` plus observed lineage links. */
  constituents: string[];
  /** KMI delta-I's asset-id to path projection map, when the asset carries one. */
  media_map?: ObservedMediaMapEntry[] | undefined;
  /**
   * KMI 0.3.5's optional §2 policy pair (MA-5) — the licence class governing THESE BYTES.
   *
   * `undefined` is the case the fold is **about**, and it is not a default: §2 states in
   * terms that *absent is not `exportable`*, and §7.1(e)'s third bullet makes a holder with
   * bytes and no governing policy fail closed at an authority boundary. Collapsing the two
   * would hand the gate the operand MA-5 is the finding about it never having.
   */
  license?: string | undefined;
  /** KMI 0.3.5's §2 egress class — `exportable` | `local-only`. Same absent-is-not-a-default rule. */
  egress?: string | undefined;
  /** False when the CAS had no bytes for it: a dangling reference (KCB delta L). */
  present: boolean;
}

export interface ObservedMediaMapEntry {
  asset?: string | undefined;
  path?: string | undefined;
}

/** A claim using a reserved relation, read as the edge it is. */
export interface ObservedLink {
  relation: string;
  from: string;
  to: string;
  world?: string | undefined;
  confidence?: number | undefined;
}

/**
 * One declared port of a capability entry, as published (KCB §2.1 / §7.1).
 *
 * Only what the provider declared, and **exactly** as it declared it: a `schema_id` is kept
 * with its prefix intact, because §7.1 step 5 puts the canonicalization **rule id** in that
 * prefix and a reader that normalized it away would have thrown out the one field that says
 * whether two digests are comparable at all.
 */
export interface ObservedPort {
  plane?: string | undefined;
  /** §7.1's port digest, prefix included (`sha256-…`, or `sha256/<rule>-…` since 0.5.0). */
  schema_id?: string | undefined;
  /**
   * §2.1's OPTIONAL digest over the participant's own declaration of the payload.
   *
   * Absent is the case §7.1's V-2 fold is **about**: a knowledge port declaring a `shape` and
   * no `payload_schema_id` says what it is *for* and not what it carries, so a consumer MUST
   * read it as *no cross-check available* rather than as evidence the payload is unchanged.
   * Collapsing absent into anything else would put the silent break back.
   */
  payload_schema_id?: string | undefined;
}

/** KCB §2.4's transport binding — a local addressing detail, never a discovery key. */
export interface ObservedBinding {
  /** The MCP tool id THIS entry is invocable at. */
  tool?: string | undefined;
  /** Where, when not the manifest's own `params.mcp`. */
  endpoint?: string | undefined;
}

/**
 * One entry of a provider's published `capabilities` list, as observed (KCB §2/§7).
 *
 * The control plane's own record kind, and the only one the four data-plane shapes above
 * cannot hold. KCB §7 makes a capability's *declaration over time* the thing under test —
 * a digest that moved, a version that did not, a successor served beside its predecessor,
 * a deprecation marked before its removal — and none of that is a claim, an asset or a
 * link. `koine/scenarios/e2e-live-schema-mutation.md` finding **V-8** is the record that
 * KCS §5's control-plane group predates KCB §7 and so cannot express any of it; this is
 * the observation half of the escape hatch KCS §7 open question 1 leans toward
 * (`../kcs/versioning.ts` is the predicate half).
 *
 * Only what the provider *declared* is read. A digest is never recomputed here: §7.1's
 * canonicalization is the provider's to run, and a console that recomputed it would be
 * asserting against its own arithmetic rather than against the card it fetched.
 */
export interface ObservedCapability {
  name: string;
  /** KCB §7.1 semver. Required — an entry without one is not a versioned declaration. */
  version: string;
  /** The port canonicalization digests the entry declared, in declaration order (§7.1). */
  schema_ids: string[];
  /**
   * Each port the entry declared, inputs then outputs, in declaration order.
   *
   * `schema_ids` above is the flattened projection of this and stays the shape every
   * digest-comparison predicate reads. The ports themselves are kept because KCB 0.5.0's
   * §7.1 step 5 made two properties **per-port** rather than per-entry: whether a knowledge
   * port declares a `payload_schema_id` (which is what decides between the cross-check and
   * this section's *no cross-check available* default), and which canonicalization **rule
   * id** a digest was produced under. A flat list of digests cannot answer either, because
   * it has lost which digest belongs to which declaration.
   */
  ports: ObservedPort[];
  /** KCB §2.4's transport binding, when the entry declares one — never derived from a name. */
  binding?: ObservedBinding | undefined;
  /** §2 / §7.3a(iii): the version at which the obligation to serve this major ends. */
  removal_version?: string | undefined;
  /** The projected spend the entry advertised (§2.1 delta K) — outside the digest (§7.1). */
  est_units?: number | undefined;
  /** §7.3d: the entry is marked deprecated. */
  deprecated: boolean;
  /** §7.3a: the version the capability is removed at. */
  removed_at?: string | undefined;
  /** V-6's proposal: the version the deprecation was declared at. */
  deprecated_at?: string | undefined;
  /** Where the registry ranked it in the answer (§7.3d) — 0 is first. */
  rank?: number | undefined;
  /** V-4's transport binding: the tool name / endpoint this major is invocable at. */
  transport?: string | undefined;
  /**
   * KCB §4.2a's delivery envelope, when the port declared one.
   *
   * `undefined` is **unknown**, never *low* — §4.2a fixes the fail-safe direction, and
   * `koine/scenarios/kcb-subscription-firehose.md` **BP-1** is the record of what the
   * absence costs: a firehose world and a trickle world were indistinguishable on every
   * field the registry indexed. Collapsing absent into a default would put that back.
   */
  volume?: ObservedVolume | undefined;
  /**
   * KCB §4.3a's effect class, when the entry declared one — reversibility × visibility.
   *
   * Same fail-safe rule and for the same reason: `undefined` reads **unknown** and an
   * unknown class is not admitted, which is what
   * `koine/scenarios/kcb-cross-owner-posture.md` **AP-7** distinguishes from an advisory
   * hint that defaults to benign and puts the cost on the reader.
   */
  effect?: string | undefined;
}

/** KCB §4.2a's port `volume` envelope, as a producer declared it. */
export interface ObservedVolume {
  /** Deliveries per second the port expects to emit at peak. */
  rate?: number | undefined;
  /** Canonical bytes per delivery (KGP §3). */
  bytes?: number | undefined;
  /** §4.2f: KMI asset references per delivery — the fetch fan-out, before binding. */
  references?: number | undefined;
  /** §4.2e's missing operand: what one delivery costs against the grant's ceiling. */
  cost?: number | undefined;
}

/**
 * One KCB §4.2d subscription control frame, as observed.
 *
 * §4.2d places the mechanism *between the two peers, on the binding's own axis* — which is
 * the only place ADR-0001 admits one (**BP-5**: the host returns addresses and leaves the
 * path). A frame is therefore an ordinary interaction between participants, which is the
 * handle **BP-6** records §5 as lacking for a stalled transport window.
 */
export interface ObservedControlFrame {
  /** The frame kind, e.g. `backpressure` or `resume`. */
  control: string;
  /** Which way it travelled along the binding. */
  direction?: 'to-producer' | 'to-subscriber' | undefined;
  /** §4.2c's three permitted answers: `resumed` | `gap-unavailable` | `resume-unsupported`. */
  answer?: string | undefined;
  /** §4.2b: whether the adaptation this frame requests or reports sheds nothing. */
  lossless?: boolean | undefined;
  /** The content-addressed delta the subscriber last saw (§4.2c). */
  basis?: string | undefined;
  /**
   * The capability version the frame announces (§7.3g).
   *
   * The successor's version on a `successor_published`, the bound major on a `deprecated` or
   * a `removal`, and the **new** version on an `entry_changed` — which §7.3g makes normative
   * because it is the fact a pinned subscriber acts on.
   */
  version?: string | undefined;
  /** §7.3a(iii)'s removal version, carried by the `deprecated` and `removal` frames. */
  removal_version?: string | undefined;
  /** §2.4's binding the frame hands over, where the successor is served elsewhere. */
  binding?: ObservedBinding | undefined;
  /** §7.3g's `entry_changed`: which declared non-shape operands moved. */
  moved?: string[] | undefined;
}

/**
 * One consumer-side **cross-check verdict**, as the consumer reported it (KCB §7.1).
 *
 * The record kind §7.1's V-2/V-9 fold needs and no other shape can hold. That fold is an
 * obligation on the **reader**: a knowledge port declaring a `shape` and no
 * `payload_schema_id` MUST be read as *no cross-check available*, a rule id the consumer does
 * not know MUST be read the same way and never as a mutation, and an unretrievable
 * declaration is **provider-attested** rather than checked. Every one of those is a verdict
 * the *consumer* reaches and states — it is not a capability declaration, a claim, an asset or
 * a link, and a provider cannot make it on the consumer's behalf.
 *
 * Recording it is what lets a replay tell a **declared absence** from a **silent break**, which
 * is the whole of what the break-test demanded: the failure V-2 names is a consumer believing
 * a digest covers something it never checked, and that belief is only observable where the
 * consumer says what it concluded.
 */
export interface ObservedCrossCheck {
  /** The capability whose port was cross-checked. */
  capability: string;
  /** The port, by the shape key or media type that names it. */
  port?: string | undefined;
  /**
   * What the consumer concluded. §7.1's own vocabulary: `no-cross-check-available` (the
   * declared-absence default), `moved`, `unchanged`, `attested`.
   */
  verdict: string;
  /** The canonicalization rule id the digest was labelled with, where the verdict turns on it. */
  rule?: string | undefined;
  /** Why — in the consumer's own words, so a report says which clause it read. */
  reason?: string | undefined;
}

/**
 * One KCB §4.3e delegated leg, as the callee reported it.
 *
 * §4.3e is the answer to **AP-5**: a declared class covers *the leg* — every dispatch made
 * to fulfil the invocation — and a re-dispatch MUST NOT present a posture wider than the
 * effective posture it was invoked under. That is a property of a chain, so it needs the
 * chain on the wire; a capability entry alone cannot carry it.
 */
export interface ObservedDispatch {
  /** The participant that made this dispatch. */
  dispatched_by: string;
  /** The capability it invoked downstream. */
  capability: string;
  /** §4.3b: the effect classes this leg presented as admitted, in declaration order. */
  admits: string[];
  /** §4.3a: the class the leg itself carries, when the callee declared one. */
  effect?: string | undefined;
}

/**
 * One **§4 identity decision**, as the resolver that made it reported it (KINP §4.1, §4.5).
 *
 * The record kind KINP 0.4.0's federation fold needs and no other shape here can hold. Both
 * clauses it covers state an obligation about *how a decision was reached*, not about the link
 * that came out of it, and the link alone cannot distinguish them:
 *
 * * **§4.5's fourth branch (MA-2)** turns on whether an **operand** was resolvable. A
 *   `based_on` emitted because the worlds differ (branch 1) and one emitted because the
 *   candidate's world could not be resolved at all (branch 4) are the same edge on the wire,
 *   and only the second is the fail-closed branch the fold added. So the trigger is recorded.
 * * **§4.1's weakest-link rule (MA-1)** is about a **view**, computed at query time over links
 *   several authorities issued. Nothing is written back over the sources — that is what makes an
 *   over-wide closure recoverable — so the closure exists only as the consumer's own report of
 *   it, and the operands the rule requires it to carry (the weakest issuer, the lowest
 *   confidence, and which of the two permitted treatments of an imported link was applied) are
 *   carried nowhere else.
 *
 * One interface with an explicit discriminator rather than two, because both are the same kind
 * of thing — a §4 resolver stating what it decided and on what — and a reader should not have to
 * know which shape a fixture reached for.
 */
export interface ObservedResolution {
  /** Which decision this is: `reconcile` (§4.5) or `closure` (§4.1). */
  resolution: string;
  /** The candidate being linked (§4.5), or the entity the view is of (§4.1). */
  of?: string | undefined;
  /** §4.5: the entity the candidate was matched against. */
  against?: string | undefined;
  /** §4.5's fourth branch: the operand the resolver could not resolve. */
  unresolvable?: string | undefined;
  /** §4.5: the relation emitted. `undefined` where it emitted nothing, which the branch allows. */
  emitted?: string | undefined;
  /** §4.5 / §11 decision 2: the decision was routed to the review queue rather than applied. */
  queued?: boolean | undefined;
  /** §4.5: the match score — so *"irrespective of the match score"* is observable, not assumed. */
  confidence?: number | undefined;
  /** §4.1: the ids the query-time view reached. */
  members?: string[] | undefined;
  /** §4.1's two permitted treatments of an imported link: `cut` or `re-evaluate`. */
  treatment?: string | undefined;
  /** §4.1: the authority that issued the weakest link on the multi-authority path. */
  weakest_issuer?: string | undefined;
  /** §4.1: the lowest confidence on that path. */
  weakest_confidence?: number | undefined;
  /** §4.1 `re-evaluate` / §11 decision 2: the consumer's OWN threshold, which it judged against. */
  threshold?: number | undefined;
  /** §4.1 `cut`: what the view withheld at the boundary — reported, never silently dropped. */
  withheld?: string[] | undefined;
}

/** One prefix two domains each registered to a different minting authority (KINP §3.4). */
export interface ObservedPrefixCollision {
  prefix: string;
  /** The minting authorities that hold it, one per domain — what makes the defect reportable. */
  authorities: string[];
}

/**
 * One **prefix-disjointness audit**, as the participant merging a result set reported it
 * (KINP §3.4, MA-7).
 *
 * §3.4 makes the prefix registry the one deliberately **non-federated** commons, and states
 * the collision rule that follows: two domains that federate MUST establish prefix
 * disjointness *before* merging any result set attributed by namespace, and a prefix held by a
 * different authority in each domain is a **reportable defect** that MUST NOT be resolved by
 * silently merging, by preferring either, or by rewriting one side.
 *
 * Every one of those is a property of the **merge**, not of any entry in it, which is why no
 * existing shape reaches it: a silently merged collision and a clean merge produce the identical
 * entry list. The audit is what makes the difference observable — which is also §3.4's own
 * argument for why the defect is reportable rather than silent.
 */
export interface ObservedPrefixAudit {
  /** The audit kind. §3.4's is `prefix-disjointness`. */
  audit: string;
  /** Whether disjointness was established over the set about to be merged. */
  disjoint: boolean;
  /** The namespaces the audit ranged over. */
  prefixes: string[];
  /** The collisions it found — empty is the clean case, not a missing field. */
  collisions: ObservedPrefixCollision[];
  /** Ids whose attribution the merger blocked rather than merging, preferring or rewriting. */
  blocked: string[];
}

export interface Facts {
  claims: ObservedClaim[];
  assets: ObservedAsset[];
  links: ObservedLink[];
  /** Content-addressed pack ids seen (KGP §2.1). */
  packs: string[];
  /** Capability declarations seen (KCB §2/§7) — the control plane's own record kind. */
  capabilities: ObservedCapability[];
  /** Subscription control frames seen (KCB §4.2d). */
  controls: ObservedControlFrame[];
  /** Delegated legs a callee reported (KCB §4.3e). */
  dispatches: ObservedDispatch[];
  /** Cross-check verdicts a consumer reported (KCB §7.1's reader obligation). */
  cross_checks: ObservedCrossCheck[];
  /** §4 identity decisions a resolver reported (KINP §4.1 closures, §4.5 reconciliations). */
  resolutions: ObservedResolution[];
  /** Prefix-disjointness audits a merger reported (KINP §3.4). */
  prefix_audits: ObservedPrefixAudit[];
}

/** Containers a pack, a delta frame or a query result nests its records under. */
const CONTAINERS = [
  'assertions',
  'claim',
  'claims',
  'links',
  'assets',
  'attachments',
  'frames',
  'deltas',
  'events',
  'results',
  'data',
  'pack',
  'packs',
  'delta',
  'snapshot',
  'result',
  'capabilities',
  // KFT §6's telemetry channel for sample previews (folded from
  // `koine/scenarios/e2e-finetune-multimodal.md` FT-L). A generative run's only meaningful
  // signal arrives under this key, and previews are KMI assets like any other — so a walk
  // that skipped it would see a diffusion finetune stream nothing at all.
  'samples',
  // The two peer-to-peer transports' own envelopes (KCB §4). An `invoke` served over MCP
  // answers a JSON-RPC `result` whose payload is `structuredContent` (beside the `content`
  // blocks a text-only client reads); over A2A it answers a Task whose payload rides the
  // `parts` of its terminal `status.message`, or of its `artifacts`. A walk that stopped at
  // the envelope would see a peer that had adopted either transport state nothing at all on
  // any plane — so a live link would observe strictly less than the delta-N stand-in it
  // replaced, and the assertions could tell the difference.
  'structuredContent',
  'content',
  'status',
  'message',
  'parts',
  'artifacts',
  // KCB §4.2d's in-band control channel and §4.3e's delegated legs. Both are control-plane
  // record kinds the four data-plane shapes cannot hold, and both ride an ordinary exchange —
  // a walk that stopped short of them would see a backpressure frame, or a re-dispatch that
  // widened a posture, as nothing at all.
  'control_frames',
  'dispatches',
  // KCB §7.1's reader obligation. A consumer's cross-check verdict is the one record kind
  // that says whether a digest was believed or declared uncheckable, and a walk that stopped
  // short of it would see a declared absence and a silent break as the same silence.
  'cross_checks',
  // KINP §4's own record kinds. A closure is a query-time VIEW and a reconciliation verdict is
  // a decision, so neither is written back anywhere — a walk that stopped at the links would
  // see §4.1's weakest issuer and §4.5's missing operand as nothing at all.
  'resolutions',
  // KINP §3.4's prefix-disjointness audit. A silently merged collision and a clean merge carry
  // the identical entry list, so the audit is the only place the difference is representable.
  'prefix_audits',
];

/** Bounded so a cyclic or pathological body cannot walk forever. */
const MAX_DEPTH = 8;

export function noFacts(): Facts {
  return {
    claims: [],
    assets: [],
    links: [],
    packs: [],
    capabilities: [],
    controls: [],
    dispatches: [],
    cross_checks: [],
    resolutions: [],
    prefix_audits: [],
  };
}

/** True when nothing on any plane was recognised — a control-plane-only exchange. */
export function isEmpty(facts: Facts): boolean {
  return (
    facts.claims.length === 0 &&
    facts.assets.length === 0 &&
    facts.links.length === 0 &&
    facts.packs.length === 0 &&
    facts.capabilities.length === 0 &&
    facts.controls.length === 0 &&
    facts.dispatches.length === 0 &&
    facts.cross_checks.length === 0 &&
    facts.resolutions.length === 0 &&
    facts.prefix_audits.length === 0
  );
}

/** Every KINP id a set of facts touched, in first-seen order (what the log stamps). */
export function idsIn(facts: Facts): string[] {
  const seen = new Set<string>();
  for (const pack of facts.packs) seen.add(pack);
  for (const claim of facts.claims) {
    if (claim.id !== undefined) seen.add(claim.id);
    seen.add(claim.subject);
    if (claim.object !== undefined) seen.add(claim.object);
    if (claim.world !== undefined) seen.add(claim.world);
  }
  for (const asset of facts.assets) {
    seen.add(asset.id);
    for (const entity of asset.attaches_to) seen.add(entity);
    if (typeof asset.source_world === 'string') seen.add(asset.source_world);
  }
  for (const link of facts.links) {
    seen.add(link.from);
    seen.add(link.to);
  }
  return [...seen];
}

/** Read every plane-typed record a response body carries. Junk yields no facts, not a throw. */
export function readFacts(body: Json | undefined): Facts {
  const facts = noFacts();
  absorb(body, facts, 0);
  attributeConstituents(facts);
  return facts;
}

function absorb(value: Json | undefined, facts: Facts, depth: number): void {
  if (depth > MAX_DEPTH || value === undefined) return;
  if (Array.isArray(value)) {
    for (const entry of value) absorb(entry, facts, depth + 1);
    return;
  }
  if (!isJsonObject(value)) return;
  if (typeof value.pack_id === 'string') facts.packs.push(value.pack_id);
  const claim = asClaim(value);
  if (claim !== undefined) {
    facts.claims.push(claim);
    const link = asLink(claim);
    if (link !== undefined) facts.links.push(link);
  }
  const asset = asAsset(value);
  if (asset !== undefined) facts.assets.push(asset);
  const capability = asCapability(value);
  if (capability !== undefined) facts.capabilities.push(capability);
  const control = asControlFrame(value);
  if (control !== undefined) facts.controls.push(control);
  const dispatch = asDispatch(value);
  if (dispatch !== undefined) facts.dispatches.push(dispatch);
  const crossCheck = asCrossCheck(value);
  if (crossCheck !== undefined) facts.cross_checks.push(crossCheck);
  const resolution = asResolution(value);
  if (resolution !== undefined) facts.resolutions.push(resolution);
  const audit = asPrefixAudit(value);
  if (audit !== undefined) facts.prefix_audits.push(audit);
  for (const key of CONTAINERS) {
    if (key in value) absorb(value[key], facts, depth + 1);
  }
}

/**
 * A KGP assertion envelope. `relation` + `subject` is the minimum that says anything —
 * an object with a `world` and nothing else is not a claim, it is a scoping header.
 */
function asClaim(value: JsonObject): ObservedClaim | undefined {
  const relation = value.relation;
  const subject = value.subject;
  if (typeof relation !== 'string' || typeof subject !== 'string') return undefined;
  const claim: ObservedClaim = { relation, subject };
  if (typeof value.id === 'string') claim.id = value.id;
  if (typeof value.world === 'string') claim.world = value.world;
  else if (value.world === null) claim.world = undefined;
  if (typeof value.object === 'string') claim.object = value.object;
  else if (value.object !== undefined && value.object !== null) {
    claim.object = JSON.stringify(value.object);
  }
  if (typeof value.confidence === 'number') claim.confidence = value.confidence;
  if (isJsonObject(value.prov)) claim.prov = value.prov;
  return claim;
}

function asLink(claim: ObservedClaim): ObservedLink | undefined {
  if (!LINK_RELATIONS.includes(claim.relation)) return undefined;
  if (claim.object === undefined) return undefined;
  const link: ObservedLink = { relation: claim.relation, from: claim.subject, to: claim.object };
  if (claim.world !== undefined) link.world = claim.world;
  if (claim.confidence !== undefined) link.confidence = claim.confidence;
  return link;
}

/** A KMI asset envelope: a KINP `asset` id, plus anything the envelope says about it. */
function asAsset(value: JsonObject): ObservedAsset | undefined {
  const id = value.id;
  if (typeof id !== 'string' || !id.includes(':asset:')) return undefined;
  const asset: ObservedAsset = {
    id,
    attaches_to: strings(value.attaches_to),
    constituents: [],
    present: value.present !== false,
  };
  if (typeof value.media_type === 'string') asset.media_type = value.media_type;
  if (typeof value.bytes === 'number') asset.bytes = value.bytes;
  // The distinction delta H turns on: stated-null (generated) vs. never stated at all.
  if (typeof value.source_world === 'string') asset.source_world = value.source_world;
  else if (value.source_world === null) asset.source_world = null;
  // KMI 0.3.5's §2 pair, read exactly as declared. Neither is defaulted: §2 makes both
  // OPTIONAL and makes absence meaningful, which is what §7.1(e) bullet 3 decides on.
  if (typeof value.license === 'string') asset.license = value.license;
  if (typeof value.egress === 'string') asset.egress = value.egress;
  if (isJsonObject(value.excerpt) && typeof value.excerpt.source === 'string') {
    asset.constituents.push(value.excerpt.source);
  }
  if (isJsonObject(value.media_map)) {
    // KMI §4.3 defines the map as an asset-id keyed object. Keep malformed values as
    // entries with an absent path so media_map_complete reports the dangling mapping.
    asset.media_map = Object.entries(value.media_map).map(([assetId, path]) => ({
      asset: assetId,
      ...(typeof path === 'string' ? { path } : {}),
    }));
  } else if (Array.isArray(value.media_map)) {
    // Accept the legacy fixture spelling while the console's stand-ins migrate to §4.3.
    asset.media_map = value.media_map
      .filter(isJsonObject)
      .map((entry) => ({
        ...(typeof entry.asset === 'string' ? { asset: entry.asset } : {}),
        ...(typeof entry.path === 'string' ? { path: entry.path } : {}),
      }));
  }
  return asset;
}

/**
 * A KCB §2 capability entry, as a provider published it.
 *
 * `name` + `version` is the minimum that identifies a *versioned declaration*: a
 * capability entry with no `version` is the shape a manifest may still carry (KCB §2 makes
 * it optional), and §7's whole vocabulary — a bump, a digest at an unchanged version, a
 * successor beside its predecessor — is unstatable about it. Reading one anyway would put
 * an entry with no version into a comparison that can only ever say "unchanged".
 */
function asCapability(value: JsonObject): ObservedCapability | undefined {
  const name = value.name;
  const version = value.version;
  if (typeof name !== 'string' || typeof version !== 'string') return undefined;
  const ports = [...portsOf(value.inputs), ...portsOf(value.outputs)];
  const capability: ObservedCapability = {
    name,
    version,
    // The flattened projection stays the shape every digest comparison reads; `ports` keeps
    // what that flattening loses, which §7.1 step 5 made load-bearing.
    schema_ids: ports
      .map((port) => port.schema_id)
      .filter((digest): digest is string => digest !== undefined),
    ports,
    deprecated: value.deprecated === true,
  };
  if (isJsonObject(value.cost) && typeof value.cost.est_units === 'number') {
    capability.est_units = value.cost.est_units;
  }
  if (typeof value.removed_at === 'string') capability.removed_at = value.removed_at;
  // §2 names the field `removal_version`; `removed_at` is the spelling the pre-0.5.0 fixtures
  // used and is kept so a card written against either text is read rather than silently
  // treated as a deprecation that names no end (§7.3a: that is not a deprecation at all).
  if (typeof value.removal_version === 'string') {
    capability.removal_version = value.removal_version;
    if (capability.removed_at === undefined) capability.removed_at = value.removal_version;
  } else if (capability.removed_at !== undefined) {
    capability.removal_version = capability.removed_at;
  }
  const binding = bindingOf(value.binding);
  if (binding !== undefined) capability.binding = binding;
  if (typeof value.deprecated_at === 'string') capability.deprecated_at = value.deprecated_at;
  if (typeof value.rank === 'number') capability.rank = value.rank;
  if (typeof value.transport === 'string') capability.transport = value.transport;
  const volume = volumeOf(value);
  if (volume !== undefined) capability.volume = volume;
  const effect = effectOf(value);
  if (effect !== undefined) capability.effect = effect;
  return capability;
}

/**
 * KCB §4.2a's `volume` envelope, taken off the entry or off whichever port declares one.
 *
 * §4.2a puts it on a **port**, because a capability may stream on one port and answer
 * synchronously on another. The entry is read too, so a producer that declares the envelope
 * once for a single-port capability is not silently seen as declaring nothing.
 */
function volumeOf(value: JsonObject): ObservedVolume | undefined {
  const declared = [value.volume, ...portFields(value, 'volume')].find(isJsonObject);
  if (declared === undefined) return undefined;
  const volume: ObservedVolume = {};
  if (typeof declared.rate === 'number') volume.rate = declared.rate;
  if (typeof declared.bytes === 'number') volume.bytes = declared.bytes;
  if (typeof declared.references === 'number') volume.references = declared.references;
  if (typeof declared.cost === 'number') volume.cost = declared.cost;
  return volume;
}

/** KCB §4.3a's effect class, off the entry or off a port that declares one. */
function effectOf(value: JsonObject): string | undefined {
  const candidates = [value.effect, ...portFields(value, 'effect')];
  return candidates.find((candidate): candidate is string => typeof candidate === 'string');
}

/** The named field of every port a capability entry declares, inputs then outputs. */
function portFields(value: JsonObject, field: string): (Json | undefined)[] {
  return [value.inputs, value.outputs]
    .flatMap((ports) => (Array.isArray(ports) ? ports : []))
    .filter(isJsonObject)
    .map((port) => port[field]);
}

/** A KCB §4.2d control frame: a `control` kind is the minimum that names one. */
function asControlFrame(value: JsonObject): ObservedControlFrame | undefined {
  if (typeof value.control !== 'string') return undefined;
  const frame: ObservedControlFrame = { control: value.control };
  if (value.direction === 'to-producer' || value.direction === 'to-subscriber') {
    frame.direction = value.direction;
  }
  if (typeof value.answer === 'string') frame.answer = value.answer;
  if (typeof value.lossless === 'boolean') frame.lossless = value.lossless;
  if (typeof value.basis === 'string') frame.basis = value.basis;
  // KCB §7.3g's lifecycle frames ride this same channel, so their operands are read here:
  // §7.3g makes the version NORMATIVE on three of the four frames, and a frame whose version
  // went unread would announce a fact no assertion could name.
  if (typeof value.version === 'string') frame.version = value.version;
  if (typeof value.removal_version === 'string') frame.removal_version = value.removal_version;
  const binding = bindingOf(value.binding);
  if (binding !== undefined) frame.binding = binding;
  if (Array.isArray(value.moved)) frame.moved = strings(value.moved);
  return frame;
}

/**
 * A KCB §4.3e delegated leg. `dispatched_by` + `capability` is the minimum that identifies
 * one; `admits` may be empty, which is the *narrowest* posture rather than a missing field.
 */
function asDispatch(value: JsonObject): ObservedDispatch | undefined {
  if (typeof value.dispatched_by !== 'string' || typeof value.capability !== 'string') {
    return undefined;
  }
  if (!Array.isArray(value.admits)) return undefined;
  const dispatch: ObservedDispatch = {
    dispatched_by: value.dispatched_by,
    capability: value.capability,
    admits: strings(value.admits),
  };
  if (typeof value.effect === 'string') dispatch.effect = value.effect;
  return dispatch;
}

/**
 * The ports a capability entry declared (KCB §2.1), in declared order.
 *
 * A port with no `schema_id` is still a port and is still read: §7.1 says a missing digest
 * means *no cross-check is available*, never *invalid manifest*, so dropping the entry here
 * would turn a declared absence into a port that was never declared.
 */
function portsOf(ports: Json | undefined): ObservedPort[] {
  if (!Array.isArray(ports)) return [];
  return ports.filter(isJsonObject).map((port) => {
    const observed: ObservedPort = {};
    if (typeof port.plane === 'string') observed.plane = port.plane;
    if (typeof port.schema_id === 'string') observed.schema_id = port.schema_id;
    if (typeof port.payload_schema_id === 'string') {
      observed.payload_schema_id = port.payload_schema_id;
    }
    return observed;
  });
}

/** KCB §2.4's `binding` object, when the entry carries one. */
function bindingOf(value: Json | undefined): ObservedBinding | undefined {
  if (!isJsonObject(value)) return undefined;
  const binding: ObservedBinding = {};
  if (typeof value.tool === 'string') binding.tool = value.tool;
  if (typeof value.endpoint === 'string') binding.endpoint = value.endpoint;
  return binding.tool === undefined && binding.endpoint === undefined ? undefined : binding;
}

/**
 * A consumer's cross-check verdict. `capability` + `verdict` is the minimum that says
 * anything: a verdict naming no capability could not be attributed to the port it read, and a
 * record naming a capability and reaching no verdict is a note rather than a cross-check.
 */
function asCrossCheck(value: JsonObject): ObservedCrossCheck | undefined {
  if (typeof value.capability !== 'string' || typeof value.verdict !== 'string') return undefined;
  const crossCheck: ObservedCrossCheck = {
    capability: value.capability,
    verdict: value.verdict,
  };
  if (typeof value.port === 'string') crossCheck.port = value.port;
  if (typeof value.rule === 'string') crossCheck.rule = value.rule;
  if (typeof value.reason === 'string') crossCheck.reason = value.reason;
  return crossCheck;
}

/**
 * A KINP §4 resolver decision. `resolution` names which one, and a record that names neither
 * §4.1 nor §4.5 is a note rather than a decision — so the discriminator is required.
 */
function asResolution(value: JsonObject): ObservedResolution | undefined {
  if (typeof value.resolution !== 'string') return undefined;
  const resolution: ObservedResolution = { resolution: value.resolution };
  if (typeof value.of === 'string') resolution.of = value.of;
  if (typeof value.against === 'string') resolution.against = value.against;
  if (typeof value.unresolvable === 'string') resolution.unresolvable = value.unresolvable;
  if (typeof value.emitted === 'string') resolution.emitted = value.emitted;
  if (typeof value.queued === 'boolean') resolution.queued = value.queued;
  if (typeof value.confidence === 'number') resolution.confidence = value.confidence;
  if (Array.isArray(value.members)) resolution.members = strings(value.members);
  if (typeof value.treatment === 'string') resolution.treatment = value.treatment;
  if (typeof value.weakest_issuer === 'string') resolution.weakest_issuer = value.weakest_issuer;
  if (typeof value.weakest_confidence === 'number') {
    resolution.weakest_confidence = value.weakest_confidence;
  }
  if (typeof value.threshold === 'number') resolution.threshold = value.threshold;
  if (Array.isArray(value.withheld)) resolution.withheld = strings(value.withheld);
  return resolution;
}

/**
 * A KINP §3.4 prefix-disjointness audit.
 *
 * `audit` + `disjoint` is the minimum that says anything: an audit that reached no verdict did
 * not establish disjointness, and §3.4 requires it to be **established**, not attempted. The
 * three lists default to empty rather than to absent, because an audit that found no collision
 * and one that did not look are the same shape otherwise — and only the first is a pass.
 */
function asPrefixAudit(value: JsonObject): ObservedPrefixAudit | undefined {
  if (typeof value.audit !== 'string' || typeof value.disjoint !== 'boolean') return undefined;
  const collisions = (Array.isArray(value.collisions) ? value.collisions : [])
    .filter(isJsonObject)
    .flatMap((entry) =>
      typeof entry.prefix === 'string'
        ? [{ prefix: entry.prefix, authorities: strings(entry.authorities) }]
        : [],
    );
  return {
    audit: value.audit,
    disjoint: value.disjoint,
    prefixes: strings(value.prefixes),
    collisions,
    blocked: strings(value.blocked),
  };
}

/**
 * Fold the lineage links into the assets they describe, so "what is this render made of"
 * is answerable from an asset alone. KMI §5 attributes a composite's analysis to its
 * *constituents'* worlds, and that walk starts here.
 */
function attributeConstituents(facts: Facts): void {
  for (const link of facts.links) {
    if (!LINEAGE_RELATIONS.includes(link.relation)) continue;
    for (const asset of facts.assets) {
      if (asset.id === link.from && !asset.constituents.includes(link.to)) {
        asset.constituents.push(link.to);
      }
    }
  }
}

/**
 * The world an id is named into (KINP §5), re-exported so assertion evaluators read the
 * grammar from one place rather than each splitting a CURIE their own way.
 */
export { worldOf };

/**
 * What a claim id identifies: its `sha256-` part. The namespace in front says who asserted it, so
 * two namespaces over one hash are one claim (KINP §6, KGP §3.1). An id with no hash is returned
 * whole, because nothing says its namespace can be ignored.
 */
export function claimIdentity(id: string): string {
  return /:claim:(sha256-[0-9a-f]+)$/.exec(id)?.[1] ?? id;
}
