# The two client-package READMEs — `@agora/kcb-client` and `@agora/relation-registry-client`

> **Status:** Archived · **Updated:** 2026-09-03 · **Owner:** agora

**Replaced by** [`clients/sdk/README.md`](../../clients/sdk/README.md) — the one installable SDK,
`@agora/sdk`. **When:** 2026-08-02, commit `a4825ea`, `agora:20-client-sdk-and-starter` US-1,
which consolidated `clients/kcb-client` and `clients/relation-registry-client` into `clients/sdk`
as `src/kcb.ts` and `src/relation-registry.ts` behind one entry point.

**Why this file exists.** That commit **deleted** both READMEs rather than archiving them. They
are the only two documentation files deleted outright in this repository's history — found by
`git log --diff-filter=D --name-only -- '*.md'`, run over the whole history by
`agora:901-docs-tell-the-truth` US-3 on 2026-09-03 — and they are recovered here, verbatim, on the
standard's rule: **nothing is deleted, it is archived with a note saying what replaced it.** The
code moved (git records it as a rename into `clients/sdk/src/`); the prose did not.

**Read this as a 2026-08-02 document, not as current.** It is here for the reasoning — the
per-package argument for why each client is *pure*, which survived the merge and is now made once
on the combined surface. For what the SDK exports **today**, read `clients/sdk/README.md`; it is
the one home and this page is not maintained against it.

**What has already moved since**, so nothing below is mistaken for a live fact:

| The archived text says | Today |
|---|---|
| two packages, `@agora/kcb-client` and `@agora/relation-registry-client` | one package, `@agora/sdk`, with `KCB_CLIENT_VERSION` and `loadRelationRegistry` on the same surface — and the public API enumerated at runtime as `SDK_API`, which `clients/sdk/src/index.test.ts` fails the build on drifting from |
| `make check-clients` "gates BOTH client packages" | `make check-clients` — "Gate: the client SDK only" (`Makefile:164`) |
| `KCB_CLIENT_VERSION` pinned to `SPEC_VERSIONS.kcb` (`0.2.0`) | still pinned to `SPEC_VERSIONS.kcb`; that pin is now `0.4.9` (`clients/sdk/src/kcb.test.ts:16`) |
| `RegistryFetchError extends Error` (carries the failing `url`) | unchanged in behaviour, rewritten in shape: the `url` is a declared field assigned in the constructor body, because anything reachable from a `node <path>.ts` script must survive Node's strip-only loader, which rejects parameter properties (see `CLAUDE.md`) |
| "The lookup verbs live in `@agora/registry`" | still true, and `createDiscoveryClient` now reaches them over HTTP from the SDK — the in-process registry API is a workspace package no consumer installs |

The two documents follow **verbatim**, with one edit: their headings are shifted down two levels
(`#` → `###`) so they nest under this note. Nothing else is changed, including the claims that
have since gone stale.

---

## 1. `clients/kcb-client/README.md`, as deleted at `a4825ea`

### `@agora/kcb-client` — the KCB control-plane client

The client library for the **KCB control plane** (`koine/specs/capability-bus.md` §2): registry
lookup and **direct-dial addressing**. It owns the *address shape* — the one projection that turns
a KCB `CapabilityManifest` into the endpoint a caller dials, and the rule for which transport that
endpoint speaks.

By ADR-0001 (decisions 2–4) it is deliberately **pure and synchronous**: it does no network I/O,
holds no HTTP client, and **never fetches or dials**. It only ever *returns endpoints* — the
module doc forbids it ever growing a "call it for me" method that relays a payload, because that
is exactly the traffic hub the topology exists to avoid. The lookup verbs live in
`@agora/registry`; this package is the address projection underneath them.

#### Build & test

Only dependency: `@agora/schemas`.

```sh
make check-clients             # from repo root: gates BOTH client packages (lint + typecheck + vitest)
# or, inside clients/kcb-client/:
npm run typecheck              # tsc -p tsconfig.json
npm run test                   # vitest run
```

#### Public API

Exported from `src/index.ts`:

- `addressOf(manifest: CapabilityManifest): ProviderAddress` — the **only** projection this client
  makes: a manifest's identity plus its published endpoints.
- `isDialable(address: ProviderAddress): boolean` — true when the address carries any endpoint.
- `endpointFor(address, capability?): string | undefined` — the URL to dial: a capability's own
  `endpoint` if it declares one, else the address's `mcp`, else its `a2a` endpoint.
- `transportOf(address, capability?): Transport | undefined` — names the transport
  `endpointFor` resolves over, precedence `openai` → `mcp` → `a2a`.
- Types: `ProviderAddress { identity; endpoints }`, `ProviderEndpoints { mcp?; a2a?; [name] }`,
  `Transport = 'mcp' | 'a2a' | 'openai'`.
- `KCB_CLIENT_VERSION` — pinned to `SPEC_VERSIONS.kcb` (`0.2.0`).

#### Usage

```ts
import { addressOf, endpointFor, transportOf, isDialable } from '@agora/kcb-client';
import type { CapabilityManifest } from '@agora/schemas';

// The manifest is obtained elsewhere — e.g. a @agora/registry lookup, or a peer's
// /.well-known/kcb-manifest.json fetched by the caller. This library does no I/O.
const address = addressOf(manifest);

if (isDialable(address)) {
  const cap = manifest.capabilities?.[0];      // e.g. { name: 'generate.text', endpoint: '…/v1/chat/completions' }
  const url = endpointFor(address, cap);       // → the URL to dial
  const wire = transportOf(address, cap);      // → 'openai' | 'mcp' | 'a2a'
  // The caller opens `wire` against `url` itself. Nothing flows through the commons.
}
```

---

## 2. `clients/relation-registry-client/README.md`, as deleted at `a4825ea`

### `@agora/relation-registry-client` — the relation-registry loader

The read-only loader for the **shared relation registry** — the vocabulary and bridge mappings
that govern KGP knowledge (`koine/specs/grounding-pack.md`). It does one fetch of koine's
`predicate-mapping.json`, follows it to the vocabulary TSVs that document names, validates them
through `@agora/schemas`, and returns an indexed view.

It **fetches; it never writes and never mirrors** — koine holds the data, agora holds the tooling
(ADR-0001). A vendored copy would be the second source of truth the registry exists to prevent.

#### Build & test

Only dependency: `@agora/schemas` (which does all the validation).

```sh
make check-clients             # from repo root: gates BOTH client packages (lint + typecheck + vitest)
# or, inside clients/relation-registry-client/:
npm run typecheck              # tsc -p tsconfig.json
npm run test                   # vitest run
```

#### Public API

Exported from `src/index.ts`:

- `loadRelationRegistry(baseUrl, options?): Promise<LoadedRegistry>` — fetches
  `${baseUrl}/registry/predicate-mapping.json` (from `RELATION_REGISTRY.mappings`), parses it via
  `parseRegistry`, follows the named vocabulary files, parses them via `parseVocabulary`,
  cross-checks with `assertRelationsResolve`, and returns the indexed registry. Uses
  `globalThis.fetch` unless you pass your own `options.fetch`.
- `indexRegistry(snapshot): LoadedRegistry` — the seam for a caller that already fetched the
  snapshot with its own transport; builds the row/egress/dialect indexes without any I/O.
- `LoadedRegistry` — the indexed view: `relation(name)`, `signature(name)`
  (`relation · arity · arg_roles · symmetric`), `entries(project)`, `egressFor(project)` (KGP
  §7.2 egress class, most-restrictive wins), `dialectFor(project)` (KGP §5 dialect tier, highest
  wins).
- `RegistryFetchError extends Error` (carries the failing `url`); a validation/version mismatch
  throws `@agora/schemas`'s `RegistryError`.
- `RegistryFetch` / `LoadOptions` — the structural `fetch` slice a load needs.

#### Usage

```ts
import { loadRelationRegistry } from '@agora/relation-registry-client';
import { filterPackForEgress, assertPackEgress } from '@agora/schemas';

const registry = await loadRelationRegistry('https://koine.example');
// → fetches registry/predicate-mapping.json, then the vocabulary TSVs it names, validates + indexes.

registry.relation('cine:shows')?.arity;                 // 2
registry.signature('soc:parent_of');                    // 'soc:parent_of · 2 · parent|child · false'

const egress = registry.egressFor('some-project');      // (predicate) => 'exportable' | 'local-only'
registry.dialectFor('some-project')('rule_applies');    // e.g. 'full-prolog'

// Close the producer → consumer egress loop (KGP §7.2) with the loaded egress lookup:
const { pack: safe } = filterPackForEgress(pack, egress);   // producer strips local-only
assertPackEgress(safe, egress);                             // consumer verifies (throws on a leak)
```

Pass a custom transport with `loadRelationRegistry(base, { fetch })`, or index an
already-fetched snapshot with `indexRegistry(snapshot)`.
