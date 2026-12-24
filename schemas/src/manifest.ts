/**
 * The KCB capability manifest — `koine/specs/capability-bus.md` §2.
 *
 * The manifest is what a provider publishes about itself and what the registry (§3)
 * indexes. Wire keys are `snake_case` exactly as the spec writes them: these objects
 * arrive verbatim from another process (the provider-router publishes it from Python), so
 * renaming them here would make the TypeScript side a translation layer rather than a
 * reader of the contract.
 *
 * Post-0.3.0 the manifest is no longer a standalone document: it rides as the `params` of a
 * single {@link KCB_MANIFEST_EXTENSION_URI} extension on the provider's A2A AgentCard (§2,
 * see `agent-card.ts`). {@link parseManifest} takes the whole card and narrows that extension
 * out of it — matching either namespace root, because §2.3a makes both name the same extension
 * until KCB `KCB_LEGACY_EXTENSION_URI_REMOVED_IN` (`agent-card.ts`); {@link parseManifestBody}
 * narrows a bare `params` body on its own.
 *
 * Both validate and *narrow*. A provider's manifest is authoritative (§3), so a field this build
 * reads must be well formed or the manifest is refused by its path, and anything this version does not model — inside the `params` body or on the surrounding
 * card — must survive being read.
 */
import {
  isKcbManifestExtensionUri,
  KCB_MANIFEST_EXTENSION_URI,
  type AgentCard,
  type AgentExtension,
} from './agent-card.ts';
import { parseKinpId } from './identity.ts';

/**
 * A port: a typed connection point, used by `produces`/`consumes` and by every
 * capability's `inputs`/`outputs`. Its `plane` selects the type vocabulary (§2.1).
 */
export type Port = KnowledgePort | MediaPort | EntityPort;

/** What any port may carry beside its type vocabulary. */
interface PortExtras {
  /**
   * `sha256-<hex>` or `sha256/<rule>-<hex>` over the port's canonicalized shape (§7.1). Absent
   * means no cross-check is available, never that the manifest is invalid.
   */
  schema_id?: string;
  /** The delivery envelope a subscriber can expect (§4.2a). Not validated. Absent reads unknown, never low. */
  volume?: Record<string, unknown>;
  /** This port's own effect class (§4.3a). Not validated: a reader that cannot use it reads unknown. */
  effect?: EffectClass;
}

/** Typed by KGP dialect + an optional payload `shape` and world scoping. */
export interface KnowledgePort extends PortExtras {
  plane: 'knowledge';
  shape?: string;
  dialect?: string;
  worlds?: string[];
  /**
   * A digest of the provider's own declaration of the payload (§2.1, V-2). `shape` is only a name,
   * so a port without this gives a reader no way to tell whether the payload behind it changed.
   */
  payload_schema_id?: string;
}

/** Typed by KMI media types, optionally scoped to worlds by pattern (delta J). */
export interface MediaPort extends PortExtras {
  plane: 'media';
  media_types: string[];
  world_pattern?: string;
  shape?: string;
}

/** Typed by KINP entity types. */
export interface EntityPort extends PortExtras {
  plane: 'entity';
  types: string[];
}

/** What invoking a capability is projected to cost, in KCB budget units (§2.1 delta K). */
export interface CapabilityCost {
  est_units: number;
  /** Which rung of the provider's own ladder that estimate is for, when it has one. */
  tier?: string;
  unit?: string;
  /** The meter `est_units` counts, when the provider names one (KFT §2/§7 prices in
   * `gpu-seconds`). Pass-through, like `unit`; the narrower only checks `est_units`. */
  meter?: string;
  quantity?: number;
  /** Human-readable statement of the request the estimate prices — costs only compare
   * between providers when the basis does. */
  basis?: string;
  /** True when the provider could not price this route. Not the same as free: an
   * unpriced capability must never be preferred over a known-zero-cost one. */
  unpriced?: boolean;
}

/**
 * What an invocation does that its caller cannot undo, and whether that is confined to the
 * callee's authority domain (§4.3a, added at KCB 0.4.8 applying koine ADR-0013).
 *
 * The operand a declared autonomy posture reads. Before it, the fabric expressed **spend**
 * fully — grants, ceilings, projected cost — and **irreversibility** nowhere, so a caller's
 * posture across an ownership boundary was not weak but *inapplicable*: there was nothing on
 * the wire for it to read.
 *
 * Two rules travel with this type and neither is optional:
 *
 * - **An absent `effect` reads as `unknown`, never as harmless.** A reader that gates on class
 *   MUST NOT treat a capability that declares none as safe — §4.3a is explicit that a default
 *   reading as benign converts a missing declaration into a silent grant of permanence. That is
 *   why this field is optional here and why `unknown` has no spelling: absence *is* the value.
 * - **There is no total order over classes.** §4.3b: the two axes are independent, so two
 *   postures may each be stricter than the other on a different axis and neither is "higher".
 *   Nothing in this package ranks, sorts or compares two of these, and a consumer that needs an
 *   ordering supplies it in its own projection.
 *
 * Like `cost` and `volume` it sits **outside** the port's `schema_id` digest (§7.1), so
 * declaring or re-declaring it is not a payload break.
 */
export interface EffectClass {
  /**
   * `none` — changes no state that outlives the invocation. `local` — changes state inside the
   * callee's own authority domain, and the callee offers an inverse reachable on this bus.
   * `irreversible` — has no inverse on this bus, by anyone.
   */
  reversibility: 'none' | 'local' | 'irreversible';
  /**
   * `internal` — observable only inside the callee's authority domain. `external` — observable
   * outside it once made: publication, egress across an authority boundary, a dispatch to a
   * third participant, or an act with a referent off the fabric entirely.
   */
  visibility: 'internal' | 'external';
  /** Informative, and read by no gate. */
  note?: string;
}

/** A named, invocable unit. Its inputs and outputs are ports, so they span planes. */
export interface Capability {
  name: string;
  /**
   * Semver, and never part of `name`: `(name, version)` is what is discovered, granted and pinned
   * (§7.1). Absent, or not semver, reads as `0.0.0`-unknown.
   */
  version?: string;
  /**
   * Where this entry's major is invocable, when that is not `name` at the provider's MCP address
   * (§2.4). A consumer reads it and never derives one.
   */
  binding?: CapabilityBinding;
  /** Marked for retirement (§7.3a). Absent means not deprecated. */
  deprecated?: boolean;
  /** The version at which the obligation to serve this major ends (§7.3a). */
  removal_version?: string;
  /**
   * KCB §4.3a — this capability's declared {@link EffectClass}. Absent reads `unknown`, which is
   * a class like any other and is admitted only where a posture names it explicitly; it is never
   * read as harmless. Declared by the participant that *implements* the capability, on its own
   * card (ADR-0007) — no registry holds it and no third party asserts it on another's behalf.
   */
  effect?: EffectClass;
  inputs?: Port[];
  outputs?: Port[];
  cost?: CapabilityCost;
  /** Where this specific capability is invoked, when it differs from the provider's
   * endpoints. The registry hands it back so the caller dials it directly. */
  endpoint?: string;
  provider?: string;
  model?: string;
  /** KFT §3.1 fine-tune modality this capability serves (`text-generation`, `text-to-image`,
   * …). A pass-through refinement the narrower leaves untouched; the finetune registry reads
   * it for FT-K provider selection and modality discovery. */
  modality?: string;
  /** KFT §3.1 methods this capability serves (`sft`, `lora`, `qlora`, …). Pass-through; FT-K
   * selection reads it to filter candidates by the job's `method`. */
  methods?: string[];
}

/** A capability entry's transport address (§2.4). */
export interface CapabilityBinding {
  /** The MCP tool id this entry is invocable at. */
  tool?: string;
  /** The MCP endpoint serving it. */
  endpoint?: string;
}

export interface ManifestAuth {
  scheme?: string;
  grants_required?: string[];
  /**
   * The grant **issuers** this provider honours, by KINP id (KCB §5, MA-6; added optional at
   * 0.4.9). Optional on read and on write exactly like `version` and `schema_id`: a card that
   * omits it is a conformant manifest, and in a single-host deployment it is simply the host
   * that provisioned the registry.
   *
   * Its meaning is §5's, not §2's, and it is not a *widening*: a federation is a **stated** set
   * of accepted issuers, never an implicit one, so a provider that states none honours only its
   * own domain's issuer and a grant from an issuer it does not accept is not authorization at
   * all — the provider fails closed and refuses, exactly as for a missing grant. Publishing a
   * card that a peer registry indexes is not consent to another domain's governance.
   */
  accepted_issuers?: string[];
  [key: string]: unknown;
}

/** Shared with the KGP pack manifest (§5). */
export interface ManifestSigning {
  key_id: string;
  alg: string;
}

export interface CapabilityManifest {
  kcb_version: string;
  /** KINP identity — a capability provider is itself a fabric entity (§2). */
  identity: string;
  /** Named addresses. `mcp`/`a2a` are the spec's examples; a provider publishes the
   * addresses it actually serves, and only those. */
  endpoints: Record<string, string>;
  version?: string;
  produces?: Port[];
  consumes?: Port[];
  capabilities?: Capability[];
  auth?: ManifestAuth;
  signing?: ManifestSigning;
}

/** Thrown by {@link parseManifest}; the message names the offending path. */
export class ManifestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ManifestError';
  }
}

/**
 * The KCB minors this build can read, inclusive.
 *
 * The extension URI names the payload's shape family and has not moved since 0.3.0, and §2 says
 * readers and cards across these minors interoperate in both directions. This is what agora
 * *reads*; `SPEC_VERSIONS.kcb` is what it implements and emits, and may be older than the newest
 * minor here. Raise `newest` once that minor's text has been read, not before.
 */
export const KCB_READABLE_MINORS = { oldest: '0.3', newest: '0.5' } as const;

/**
 * True when a manifest's KCB version can be read by this build. A minor outside
 * {@link KCB_READABLE_MINORS} is refused loudly at the index rather than silently mis-indexed.
 */
export function isCompatibleKcbVersion(version: string): boolean {
  const theirs = /^0\.(\d+)(?:\.\d+)?$/.exec(version);
  if (theirs === null) return false;
  const minor = Number(theirs[1]);
  const [oldest, newest] = [KCB_READABLE_MINORS.oldest, KCB_READABLE_MINORS.newest].map((bound) =>
    Number(bound.split('.')[1]),
  ) as [number, number];
  return minor >= oldest && minor <= newest;
}

/** Why a version was refused, in the words every surface that refuses one uses. */
export function unreadableKcbVersion(version: string): string {
  const { oldest, newest } = KCB_READABLE_MINORS;
  return `${version} is not readable by this build, which reads KCB ${oldest} through ${newest}`;
}

/**
 * Validate an A2A AgentCard and narrow the KCB manifest out of its extension.
 *
 * Locates the single `capabilities.extensions[]` entry whose `uri` names the KCB manifest
 * extension — either namespace root, per §2.3a — and validates its `params` as a
 * {@link CapabilityManifest} via {@link parseManifestBody}. The card itself is left as it was, and
 * fields this version does not model — on the card or inside the extension `params` — survive
 * (§3). Throws {@link ManifestError} naming the offending path if the extension is missing,
 * duplicated, or carries params that fail validation.
 *
 * Where a card carries **both** roots the current-root entry is authoritative and the legacy
 * mirror is not a second, distinct manifest (§2.3c) — so a producer serving the compatibility
 * mirror parses as the one manifest it is, not as a duplicate.
 *
 * §2 puts the provider's identity and A2A address on the card and its MCP address in `params.mcp`,
 * so `params` need carry neither `identity` nor `endpoints`. They are read off the card onto a
 * copy; an address `params.endpoints` states itself wins over the card's.
 */
export function parseManifest(value: unknown): CapabilityManifest {
  const params = kcbExtensionParams(value);
  return parseManifestBody(withCardFacts(value as AgentCard, params));
}

/** `params` completed with the identity and addresses §2 leaves on the surrounding card. */
function withCardFacts(card: AgentCard, params: Record<string, unknown>): Record<string, unknown> {
  if (params.identity !== undefined && params.identity !== card.name) {
    // Two KINP ids on one card is two providers. A `name` that is not one is only a label.
    if (parseKinpId(card.name) !== undefined) {
      throw new ManifestError(
        `agent_card.name ${show(card.name)} and manifest.identity ${show(params.identity)} ` +
          'name different providers',
      );
    }
  }
  const stated = params.endpoints === undefined ? {} : object(params.endpoints, 'manifest.endpoints');
  optionalString(params.mcp, 'manifest.mcp');
  const endpoints: Record<string, unknown> = {};
  const a2a = a2aAddress(card);
  if (a2a !== undefined) endpoints.a2a = a2a;
  if (params.mcp !== undefined) endpoints.mcp = params.mcp;
  return { identity: card.name, ...params, endpoints: { ...endpoints, ...stated } };
}

/**
 * The card's JSON-RPC address, the one A2A binding agora speaks: A2A v1.0's interface list, in
 * either JSON spelling, else the v0.x top-level `url`, else v0.x's `additionalInterfaces`. A card
 * offering only other bindings has no address agora could dial, so it gets none.
 */
export function a2aAddress(card: AgentCard): unknown {
  const interfaces = [card.supported_interfaces, card.supportedInterfaces].find(
    (list) => Array.isArray(list) && list.length > 0,
  );
  if (interfaces === undefined) {
    const preferred = (card.preferredTransport ?? 'JSONRPC') === 'JSONRPC' ? card.url : undefined;
    return preferred ?? jsonRpcUrl(card.additionalInterfaces);
  }
  return jsonRpcUrl(interfaces);
}

/** The first JSON-RPC `url` in a list of A2A interfaces. v0.x calls the binding `transport`. */
function jsonRpcUrl(interfaces: unknown): string | undefined {
  for (const entry of Array.isArray(interfaces) ? (interfaces as unknown[]) : []) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { url, protocol_binding, protocolBinding, transport } = entry as Record<string, unknown>;
    const binding = protocol_binding ?? protocolBinding ?? transport;
    if (binding === 'JSONRPC' && typeof url === 'string' && url) return url;
  }
  return undefined;
}

/** Narrow the KCB extension's `params` out of an AgentCard, or throw naming the path. */
function kcbExtensionParams(value: unknown): Record<string, unknown> {
  const card = object(value, 'agent_card');
  const capabilities = card.capabilities;
  const extensions =
    typeof capabilities === 'object' && capabilities !== null && !Array.isArray(capabilities)
      ? (capabilities as Record<string, unknown>).extensions
      : undefined;
  const list = Array.isArray(extensions) ? extensions : [];
  const current = list.filter((entry) => extensionUri(entry) === KCB_MANIFEST_EXTENSION_URI);
  // §2.3c: the current root wins where both are served, and the legacy mirror is NOT counted as a
  // second manifest — so `expected exactly one` still means two entries under the SAME root.
  const matches = current.length > 0 ? current : list.filter(isKcbExtension);
  if (matches.length === 0) {
    throw new ManifestError(
      `agent_card.capabilities.extensions must carry the KCB manifest extension ` +
        `(uri ${KCB_MANIFEST_EXTENSION_URI}), found none`,
    );
  }
  if (matches.length > 1) {
    throw new ManifestError(
      `agent_card.capabilities.extensions carries ${matches.length} KCB manifest extensions ` +
        `(uri ${String(extensionUri(matches[0]))}), expected exactly one`,
    );
  }
  const index = list.indexOf(matches[0]);
  const extension = object(matches[0], `agent_card.capabilities.extensions[${index}]`);
  return object(extension.params, `agent_card.capabilities.extensions[${index}].params`);
}

/** An extension entry's `uri`, or nothing where the entry is not an object that carries one. */
function extensionUri(entry: unknown): unknown {
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return undefined;
  return (entry as Record<string, unknown>).uri;
}

/** True for an extension entry under EITHER namespace root — the consumer rule (§2.3a). */
function isKcbExtension(entry: unknown): boolean {
  return isKcbManifestExtensionUri(extensionUri(entry));
}

/**
 * Validate a bare KCB manifest `params` body — the payload of the AgentCard extension, on its
 * own — narrowing it in place. This is what {@link parseManifest} runs on the extracted
 * extension; callers holding a body directly (or a pre-card provider fixture) use it too.
 */
export function parseManifestBody(value: unknown): CapabilityManifest {
  const manifest = object(value, 'manifest');
  const version = string(manifest.kcb_version, 'manifest.kcb_version');
  if (!isCompatibleKcbVersion(version)) {
    throw new ManifestError(`manifest.kcb_version ${unreadableKcbVersion(version)}`);
  }
  if (parseKinpId(manifest.identity) === undefined) {
    throw new ManifestError(`manifest.identity must be a KINP id, got ${show(manifest.identity)}`);
  }
  for (const [name, endpoint] of Object.entries(object(manifest.endpoints, 'manifest.endpoints'))) {
    string(endpoint, `manifest.endpoints.${name}`);
  }
  ports(manifest.produces, 'manifest.produces');
  ports(manifest.consumes, 'manifest.consumes');
  capabilities(manifest.capabilities);
  return manifest as unknown as CapabilityManifest;
}

/**
 * Narrowing guard over {@link parseManifest}, for callers that prefer a boolean. True only for
 * a full AgentCard carrying a readable KCB manifest extension — not for a bare `params` body.
 */
export function isCapabilityManifest(value: unknown): value is CapabilityManifest {
  try {
    parseManifest(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Wrap a {@link CapabilityManifest} as the single KCB {@link AgentExtension} of an AgentCard —
 * the inverse of the extraction {@link parseManifest} performs (§2/§6).
 *
 * The manifest body becomes the extension's `params` **verbatim**: it carries only the endpoints
 * the manifest already lists — no endpoint the source does not carry is invented, mirroring the
 * provider-router's "no dead endpoint" rule (`manifest.py`). The extension is marked
 * `required: false` per the capability-bus.md §2 example, so a reader that does not speak KCB can
 * still use the card's plain A2A surface.
 */
export function toAgentCardExtension(manifest: CapabilityManifest): AgentExtension {
  return {
    uri: KCB_MANIFEST_EXTENSION_URI,
    description: 'Koine capability-bus manifest',
    required: false,
    params: manifest as unknown as Record<string, unknown>,
  };
}

/**
 * Attach `manifest` to `card` as its KCB extension, returning a new card (§2/§6). Any existing
 * KCB extension is replaced — a card carries exactly one, and {@link parseManifest} rejects more
 * — while every other extension and every card field is preserved.
 *
 * "Any existing" means under **either** namespace root: a legacy-root entry left in place would
 * be a stale mirror of a manifest that has since moved on, and §2.3c only permits a mirror whose
 * `params` are byte-identical. Replacing both is how it stays that way, and it is what makes this
 * the migration path for a card read off a peer that had not migrated.
 */
export function embedManifest(card: AgentCard, manifest: CapabilityManifest): AgentCard {
  const capabilities = card.capabilities ?? {};
  const others = (capabilities.extensions ?? []).filter(
    (extension) => !isKcbManifestExtensionUri(extension.uri),
  );
  return {
    ...card,
    capabilities: {
      ...capabilities,
      extensions: [...others, toAgentCardExtension(manifest)],
    },
  };
}

function capabilities(value: unknown): void {
  if (value === undefined) return;
  const list = array(value, 'manifest.capabilities');
  list.forEach((entry, index) => {
    const at = `manifest.capabilities[${index}]`;
    const capability = object(entry, at);
    string(capability.name, `${at}.name`);
    // koine says these SHOULD be semver, so one that is not leaves the entry readable.
    optionalString(capability.version, `${at}.version`);
    optionalString(capability.removal_version, `${at}.removal_version`);
    if (capability.deprecated !== undefined && typeof capability.deprecated !== 'boolean') {
      throw new ManifestError(
        `${at}.deprecated must be a boolean, got ${show(capability.deprecated)}`,
      );
    }
    optionalString(capability.endpoint, `${at}.endpoint`);
    if (capability.binding !== undefined) {
      const binding = object(capability.binding, `${at}.binding`);
      optionalString(binding.tool, `${at}.binding.tool`);
      optionalString(binding.endpoint, `${at}.binding.endpoint`);
    }
    ports(capability.inputs, `${at}.inputs`);
    ports(capability.outputs, `${at}.outputs`);
    if (capability.cost !== undefined) {
      const cost = object(capability.cost, `${at}.cost`);
      if (typeof cost.est_units !== 'number' || !Number.isFinite(cost.est_units)) {
        throw new ManifestError(`${at}.cost.est_units must be a finite number`);
      }
      if (cost.unpriced !== undefined && typeof cost.unpriced !== 'boolean') {
        throw new ManifestError(`${at}.cost.unpriced must be a boolean, got ${show(cost.unpriced)}`);
      }
    }
  });
}

function ports(value: unknown, at: string): void {
  if (value === undefined) return;
  array(value, at).forEach((entry, index) => {
    const port = object(entry, `${at}[${index}]`);
    // §7.2: a manifest is not refused for a port on a plane this build does not know. The port
    // stays on the record and answers no query about its type.
    string(port.plane, `${at}[${index}].plane`);
    optionalString(port.schema_id, `${at}[${index}].schema_id`);
    optionalString(port.payload_schema_id, `${at}[${index}].payload_schema_id`);
    if (port.plane === 'knowledge') {
      optionalString(port.shape, `${at}[${index}].shape`);
      optionalString(port.dialect, `${at}[${index}].dialect`);
      if (port.worlds !== undefined) {
        array(port.worlds, `${at}[${index}].worlds`).forEach((world, i) =>
          string(world, `${at}[${index}].worlds[${i}]`),
        );
      }
    }
    if (port.plane === 'media') {
      optionalString(port.shape, `${at}[${index}].shape`);
      optionalString(port.world_pattern, `${at}[${index}].world_pattern`);
      array(port.media_types, `${at}[${index}].media_types`).forEach((type, i) =>
        string(type, `${at}[${index}].media_types[${i}]`),
      );
    }
    if (port.plane === 'entity') {
      array(port.types, `${at}[${index}].types`).forEach((type, i) =>
        string(type, `${at}[${index}].types[${i}]`),
      );
    }
  });
}

function object(value: unknown, at: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ManifestError(`${at} must be an object, got ${show(value)}`);
  }
  return value as Record<string, unknown>;
}

function array(value: unknown, at: string): unknown[] {
  if (!Array.isArray(value)) throw new ManifestError(`${at} must be an array, got ${show(value)}`);
  return value;
}

function string(value: unknown, at: string): string {
  if (typeof value !== 'string' || value === '') {
    throw new ManifestError(`${at} must be a non-empty string, got ${show(value)}`);
  }
  return value;
}

function optionalString(value: unknown, at: string): void {
  if (value !== undefined) string(value, at);
}

function show(value: unknown): string {
  return value === undefined ? 'nothing' : JSON.stringify(value);
}
