/**
 * The A2A AgentCard and the KCB manifest extension it carries — `koine/specs/capability-bus.md`
 * §2/§6 (post-0.3.0).
 *
 * A capability provider already publishes an **A2A AgentCard** at the standard
 * `/.well-known/agent-card.json`; it carries the provider's identity (`name`, a KINP agent id)
 * and its A2A service address (`supported_interfaces[].url`, or `url` on a v0.x card). Rather than publish a second, standalone
 * `/.well-known/kcb-manifest.json`, KCB rides as one **named extension** of that card: a single
 * entry under `capabilities.extensions[]` whose `uri` is {@link KCB_MANIFEST_EXTENSION_URI} and
 * whose `params` object is the KCB payload (§2, §2.2). That URI's namespace root moved at KCB
 * 0.4.1, so a *reader* matches it with {@link isKcbManifestExtensionUri} — both roots name the
 * same extension until KCB {@link KCB_LEGACY_EXTENSION_URI_REMOVED_IN} (§2.3).
 *
 * These types model the *card*, not the KCB payload — `manifest.ts` narrows the payload out of
 * `params`. The index signatures are load-bearing: the provider's card is authoritative (§3), so
 * fields this build does not model — on the card, on `capabilities`, or on an extension — must
 * survive being read (narrow-in-place, §2.2 preserves `signing` and anything future).
 */

/**
 * One `AgentExtension` on an AgentCard — A2A's standard, in-band way to attach
 * protocol-specific metadata without forking the card schema (§2). The KCB manifest is one such
 * extension, identified by {@link KCB_MANIFEST_EXTENSION_URI}.
 */
export interface AgentExtension {
  uri: string;
  description?: string;
  required?: boolean;
  params?: Record<string, unknown>;
}

/** An AgentCard's `capabilities` block; `extensions` is where KCB (and any peer) attaches. */
export interface AgentCapabilities {
  extensions?: AgentExtension[];
  [key: string]: unknown;
}

/**
 * The A2A AgentCard served at `/.well-known/agent-card.json`. `name` is the provider's KINP
 * agent id and the KCB manifest is an entry in `capabilities.extensions[]` (§2). A v1.0 card lists
 * its service addresses in `supported_interfaces`, a v0.x one names it in `url`; `manifest.ts`'s
 * `a2aAddress` reads either.
 */
export interface AgentCard {
  name?: string;
  url?: string;
  /** Written by the provider and unchecked here, like the rest of the card. */
  supported_interfaces?: unknown;
  capabilities?: AgentCapabilities;
  [key: string]: unknown;
}

/**
 * The stable URI identifying the KCB capability-manifest extension on an AgentCard —
 * `capability-bus.md` §2 (0.3.0), namespace root moved to a `w3id.org` permanent identifier at
 * 0.4.1 (§2.3). This is the TypeScript source of the literal; parsing and emitting both key
 * off this constant. The routers, trainer and translation service mirror it in their own languages,
 * and their suites pin the copies.
 *
 * Only the namespace *root* moved. The `kcb/manifest/<version>` path and its `0.3` version
 * segment are byte-unchanged, so this URI and the legacy-root one name the same
 * manifest-payload family and the same payload shape (§2.3, "What moved").
 */
export const KCB_MANIFEST_EXTENSION_URI = 'https://w3id.org/koine/kcb/manifest/0.3';

/**
 * The **legacy** extension URI — the same manifest extension under the namespace root KCB used
 * before 0.4.1 (§2.3, "What moved"). Deprecated at KCB 0.4.1, removed at KCB
 * {@link KCB_LEGACY_EXTENSION_URI_REMOVED_IN}.
 *
 * It is here because the URI is a **matching key**, not a fetch target: a peer that has not yet
 * migrated still publishes this string, and §2.3a makes a consumer that matches only one of the
 * two roots *non-conformant* for the duration of the window. So agora accepts it and never emits
 * it (§2.3b) — `manifest.ts`'s emitters, and every producer in this tree, write the current root
 * only.
 *
 * The root is unregistered (verified 2026-08-11: DNS held no record), which is why it moved; this
 * constant is the one place in agora that still spells it, so retiring the window is a deletion
 * rather than a search.
 *
 * @deprecated Accepted only for KCB §2.3's dual-accept window. Never emit it, and delete this
 * constant and every acceptance of it when agora pins KCB
 * {@link KCB_LEGACY_EXTENSION_URI_REMOVED_IN} — `agent-card.test.ts` fails on that bump to say so.
 */
export const KCB_MANIFEST_EXTENSION_URI_LEGACY = 'https://koine.dev/kcb/manifest/0.3';

/**
 * The KCB minor at which §2.3's dual-accept window closes — past it a producer MUST NOT emit the
 * legacy URI and a consumer is no longer obliged to accept it (§2.3e). Not a date: §7.3b measures
 * the window in KCB's own minor versions.
 *
 * The obligation ends, the readability does not — §7.3f/§7.4 keep an archival record naming the
 * legacy URI resolvable, and §7.3e allows this version to move later, never earlier.
 */
export const KCB_LEGACY_EXTENSION_URI_REMOVED_IN = '0.6.0';

/**
 * True for either namespace root — the matching rule §2.3a requires of a *consumer*: an entry
 * carrying the legacy root and one carrying the current root identify the **same** KCB manifest
 * extension, and `params` is read identically from either.
 *
 * Every consumer-side match in this tree keys off this predicate rather than comparing to
 * {@link KCB_MANIFEST_EXTENSION_URI} directly. Producers do the opposite: they emit
 * {@link KCB_MANIFEST_EXTENSION_URI}, never a legacy entry (§2.3b).
 */
export function isKcbManifestExtensionUri(uri: unknown): boolean {
  return uri === KCB_MANIFEST_EXTENSION_URI || uri === KCB_MANIFEST_EXTENSION_URI_LEGACY;
}
