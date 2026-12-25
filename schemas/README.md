# `schemas` — the shared koine schemas & protocol types

`@agora/schemas` is the one place the koine contracts become **TypeScript**: the manifest
schemas, the interchange-artifact JSON Schemas, the protocol types, and the single pinned set of
spec versions this build implements. Every other TypeScript area (registry, resolver, clients,
console) depends on it, and both provider-router implementations pin their `kcb_version` to the
constant it exports, so the whole tree speaks **one** version of each spec.

It vendors nothing it can help — the relation vocabulary lives in koine and each predicate
mapping in its own deployment — but it does carry
byte-for-byte snapshots of koine's JSON Schemas and a test fixture, each with a `--check`
regenerator so a drift fails a gate instead of shipping.

## Build & test

Only dependency: `ajv`.

```sh
make check-schemas             # from repo root: lint + typecheck + vitest for @agora/schemas
# or, inside schemas/:
npm run typecheck              # tsc -p tsconfig.json
npm run test                   # vitest run
npm run regen:koine-schemas    # refresh both vendored koine JSON-Schema copies (here and trainer/) from koine
npm run regen:koine-fixture    # refresh the relation-registry test fixture
# each regen has a :check variant that verifies instead of rewriting (exit 1 on drift)
npm run check:koine-pins       # SPEC_VERSIONS vs koine's own `**Spec version:**` headers
npm run check:gated-ships      # what became of the koine gates agora's tasklists declared
```

The last two are repo-level gates that happen to live here (they read a sibling `koine` checkout,
and skip loudly when there is none): `src/conformance/koine-pin-drift.ts` catches a pinned
**version** that outran koine, `src/conformance/gated-ship-report.ts` a **clause that was never
written** — a tasklist that declared a koine gate and shipped without it (agora:55). Both are
`make` targets (`check-koine-pins`, `check-gated-ships`), prerequisites of `check-schemas`, and
have a vitest beside them so `check-ts` enforces them too.

## What it exports

Everything is re-exported from `src/index.ts` **except** the two entry points that are not
environment-free: the validator (`@agora/schemas/validator` — it reads the vendored schemas off
disk, so it is Node-only, and re-exporting it put `node:fs`/`node:path` in the module graph of
every consumer including the console's browser bundle) and the generated test fixture
(`@agora/schemas/fixtures` — test data, not a library surface).

This package is **published** alongside `@agora/sdk`, which is its one dependent outside the
workspace; `make build-sdk` emits its `dist/` and stages the publishable copy.

- **`versions.ts`** — `SPEC_VERSIONS`, one koine version per spec. The single source of the
  spec versions; `provider-router`'s `test_skeleton.py` reads this file and asserts the Python
  `KCB_VERSION` agrees, so drift is a gate failure, not a production surprise.
- **`validator.ts` / `validate.ts`** (imported as `@agora/schemas/validator`) — the ajv
  (draft-2020-12) **structural** validator over the
  six ported koine interchange artifacts: `validate(name, instance): string[]` (empty ⇒ conforms)
  and `ARTIFACT_SCHEMAS` (`grounding-pack`, `canonical-world-export`,
  `entity-grounding-snapshot`, `canonical-graph-export`, `dataset-jsonl-header`, `finetune-job`).
  `validate.ts` is the CLI (`main(argv)`), exit **0** valid / **1** invalid / **2** usage —
  byte-identical to the Python `artifact_validator.py`, the pairing `make check-conformance`
  loops both over.
- **`registry-schema.ts`** — the relation-registry schema + validator: `parseRegistry(value)`,
  `parseVocabulary(files)`, `assertRelationsResolve(document, relations)` (every mapped relation
  must exist in the TSV), `assertSignatureStability(published, candidate)` (rejects an edit that
  moved a published `relation · arity · arg_roles · arg_types · symmetric`, which would silently re-hash every
  claim id, KGP §3), plus `relationSignature`, `diffSignatures`, and the `RegistryError` class.
- **`relation-registry.ts`** — `RELATION_REGISTRY` (version `0.4.2`, repo `koine`, and the paths
  the vocabulary lives at). A *pointer*, never a copy.
- **`axes.ts`** — the three orthogonal axes of a relation and §7.2 egress enforcement:
  `DIALECT_TIERS` (KGP §5), `EGRESS_CLASSES` (§7.2), `TRUST_TIERS`. Egress has teeth in both
  directions — `filterPackForEgress` drops `local-only` at pack construction (producer's duty),
  `assertPackEgress` lets a consumer reject a pack that still carries some (throws `EgressError`);
  `egressOf` fails closed to `local-only`. A violation names the record it reports: `PACK_ID_KEYS`
  /`packRecordId` read the identifier by the key **the record's own §2 section** uses — `csid` in
  `entities`, the claim `id` in `assertions`/`links`/`provenance` — and the report carries the
  `idKey` alongside the value, so a violation resolves back to a row without guessing the column.
  **Both** reports name and place their records — `EgressViolation` on the consumer side,
  `WithheldRecord` on the producer side. And the record types are split by identifier key
  (`CsidBearing` for `entities`, `IdBearing` for the rest), so `pack.entities[0].id` — the
  original defect — is a compile error rather than an empty field in a report. See
  [the sweep](../docs/reference/pack-record-identifier-sweep.md) for every site that was checked.
- **Protocol types** — `manifest.ts` (KCB §2 capability manifest: `parseManifest`, `Capability`,
  `Port`, `CapabilityManifest`), `agent-card.ts` (A2A AgentCard + the KCB extension),
  `scenario.ts` (KCS conformance-scenario document + `STEP_KINDS`), `identity.ts` (KINP §3.2
  compact ids: `parseKinpId`, `KINP_KINDS`, `worldOf`), `planes.ts` (`PLANES`), `json.ts`
  (`canonicalJson`).

`scripts/regen-koine-*.mjs` derive the vendored snapshot under `src/koine-schemas/` and the test
fixture under `src/fixtures/koine-registry/` from a sibling `koine` checkout; `--check` verifies
the committed copy still matches. A copy can wait with a held pin: `src/conformance/held-schemas.json`
names the exact koine file that was read, and the check fails when koine changes it again. The fixture's predicate mapping is a sample: koine publishes none,
so it is not compared with anything.

## Structural validation only — where semantic admission lives

Both validator CLIs answer exactly one question: *does this instance conform to the koine JSON
Schema?* They carry no policy. That boundary matters most for `finetune-job` (KFT §3, agora:41),
which the conformance loop admits **structurally and nothing more**:

| Judgement | Clause | Who makes it |
|---|---|---|
| the job manifest is well-formed — required fields, enums, types, `$ref` resolution | KFT §3 | **here**, in both ecosystems: `validate('finetune-job', job)` / `python -m agora_provider_router.artifact_validator finetune-job job.json`, looped by `make check-conformance` |
| `modality × method` is a compatible pair (e.g. `dpo × text-to-image` is not) | KFT §3.1, FT-F | the **provider** at `invoke` — `trainer/README.md` §"Admission, engines & telemetry" |
| effective egress over `{data ∪ base model}`, and the placement it permits | KFT §4.2, FT-B/FT-J | the **provider** — `trainer/README.md` §"Egress-gated placement & spend gating" |
| the per-job `gpu-seconds` estimate against the grant's ceiling | KFT §7, FT-E | the **provider** — it needs resolved dataset cardinality and the caller's grant, neither of which is in the manifest |
| which provider serves the job (general vs. a caller's specialized one) | KFT §8/§9, FT-K | the discovery **registry** — `registry/src/select.ts` |

So a schema-valid job is *admissible*, not *admitted*: the validator says the paperwork parses, the
provider decides whether the run may happen. Keeping the split here is what lets a caller check its
own job offline — and CI gate a fixture — without importing agora's policy, and lets a
**specialized** provider in someone else's repo (FT-K) reuse the structural check without
inheriting the general trainer's admission rules. Semantic rules do not belong in this package: put
one here and every peer would silently inherit a judgement only a provider has the facts to make.

`make check` reaches this through `check-conformance`, so a regression in the schema or in either
validator turns the whole gate red — the self-gating "first gate" property. The Makefile's
`ARTIFACTS` list is itself pinned to `ARTIFACT_SCHEMAS` by
`src/conformance/gate-coverage.test.ts`, so the loop cannot quietly stop covering an artifact.

The schema itself is pinned, never forked: `src/koine-schemas/finetune-job.schema.json` is
byte-identical to koine's copy (`regen:koine-schemas:check`), or held at one that
`src/conformance/held-schemas.json` declares, *and* to the trainer's vendored copy
(`src/koine-schema-drift.test.ts` ⇔ `trainer/tests/test_schema_drift.py`).

## Usage

```ts
import {
  validate,
  parseVocabulary, parseRegistry, assertRelationsResolve,
  filterPackForEgress, assertPackEgress,
  RELATION_REGISTRY, SPEC_VERSIONS,
} from '@agora/schemas';

// Structural validation of an interchange artifact against a ported koine schema.
const errors = validate('grounding-pack', pack);   // string[] — empty means it conforms
if (errors.length) throw new Error(errors.join('\n'));

// Cross-check a deployment's mapping against koine's vocabulary.
const relations = parseVocabulary(vocabFiles);
assertRelationsResolve(parseRegistry(mappingJson), relations);

// Egress (KGP §7.2), enforced both ways.
const { pack: safe } = filterPackForEgress(pack, relationEgress);  // producer drops local-only
assertPackEgress(receivedPack, relationEgress);                    // consumer rejects a leak

console.log(RELATION_REGISTRY.version, SPEC_VERSIONS.kgp);         // "0.4.2" "0.6.0"
```

CLI form (the same contract the Python validator answers to):

```sh
node schemas/src/validate.ts grounding-pack ./pack.json   # exit 0 valid / 1 invalid / 2 usage
```

koine's vocabulary and a sample mapping are available to tests only, off the library surface:

```ts
import { KOINE_VOCABULARY, KOINE_PREDICATE_MAPPING } from '@agora/schemas/fixtures';
```
