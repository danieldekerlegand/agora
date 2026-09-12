# `record.id` vs `csid` — every site that reads a pack record's identifier

> **Status:** Current · **Updated:** 2026-08-26 · **Owner:** agora

A KGP §2 grounding pack does **not** identify its four record sections alike. koine's own
`grounding-pack.schema.json` keys an entity record by `csid` — *"structurally the KINP entity CURIE
(identity.md §7.1) — **never a producer-local ad-hoc id**"*, required — and keys an assertion or a
link by the content-addressed claim `id` (§3). One shape, two identifier keys.

`inspectPackEgress` read `record.id` for all four, so the §7.2 egress report named an offending
entity **without an identifier**: enforcement fired and remediation could not begin. That was
fixed as agora:83 US-1. `record.id` versus `csid` is a *shape confusion*, not a typo, so US-2 swept
for the rest of the class. This page is the record of that sweep — what was checked, what was
found, what was decided, and the guard that closes the class.

**Applies to:** KGP `grounding-pack.md` §2/§3/§7.2 (`../../../koine/specs/grounding-pack.md`) and
its schema, mirrored at `schemas/src/koine-schemas/grounding-pack.schema.json`.

---

## The key per section, as koine writes it

| Section | Key | Required? | koine's words |
|---|---|---|---|
| `entities` | `csid` | yes | "each keyed by a `csid` … never a producer-local ad-hoc id" |
| `assertions` | `id` | yes | "each `id` is the content-addressed claim id (KGP §3)" |
| `links` | `id` | yes | "themselves assertions using KINP's reserved relations … so each `id` is a content-addressed claim id" |
| `provenance` | `id` | **koine is silent** | the section is modelled as a bare `{"type":"object"}` — see §4 below |

The table lives in code as `PACK_ID_KEYS` (`schemas/src/axes.ts`), with the clause quoted per row,
and `packRecordId(section, record)` is the only sanctioned reader.

---

## 1. Found and fixed

### F-1 — the ingest path accepted the key koine rules out (`resolver/src/grounding.ts`)

`createGroundingResolver().ingest` read an entity's identifier as
`str(entry.csid) ?? str(entry.id)`. The same confusion as the §7.2 report, pointing the other way:
instead of *reading* the wrong key it *accepted* one. A record that koine's schema rejects outright
was admitted, indexed under a producer-local key that resolves in no conformant store, and every
later `resolve` against it answered with an id no peer can dereference. Worse, the refusal sitting
directly under it — `an entity record carries no csid` — could never fire for exactly the packs
that earned it.

**Fixed.** The ingest reads `packRecordId('entities', entry)`, so `csid` and nothing else. An entity
keyed only by `id` is now refused `malformed-entity` with the clause in the reason, placed by
section + index (it cannot be *named*: the one key that names it is the one the pack omitted).
Covered by `resolver/src/grounding.test.ts` — "refuses an entity record keyed by a producer-local
id instead of a csid", which fails on the pre-fix line.

### F-2 — the producer's withheld report could not identify what it withheld (`schemas/src/axes.ts`)

`filterPackForEgress` returned `Withheld<EgressBearing>[]`: the record and its egress class, with
**no section and no index**. That is the same defect one level down and on the other side of §7.2 —
the producer's report of what it held back mixes four sections into one list, so a reader cannot
tell which section a record came from, which key names it, or where it sat. An operator who cannot
find the record cannot act on the report, whichever side wrote it.

**Fixed.** `WithheldRecord<T>` extends `Withheld<T>` with `section`, `index`, `id` and `idKey` —
the same four coordinates `EgressViolation` carries, so the two halves of §7.2 report alike.
`index` points into the pack **as it arrived**, not into what survived the filter.

---

## 2. Checked and correct — no change

Named so a reader can tell a site that was examined from one that was missed.

| Site | What it reads | Verdict |
|---|---|---|
| `knowledge/src/pack.ts` | `PackEntity.csid`, `PackAssertion.id`, `PackAgent.id` | The producer emits the contracted key per section. It is the shape `PACK_ID_KEYS` was read against. |
| `knowledge/src/projection.ts:181` | `entity.csid` → JSON-LD `@id` | Correct, and correct for the right reason: a §4.1 projection that emitted a producer-local id would mint an unresolvable IRI. |
| `knowledge/src/sync.ts:133` | `pack.assertions.concat(pack.links).map((r) => r.id)` | Correct — the receipt lists **claim** ids, and it never touches `entities`. |
| `resolver/src/grounding.ts` (link ingest) | `str(entry.claim) ?? str(entry.id)` | Correct, and *not* an instance: both name the same claim: `id` is the KINP envelope form `<producer>:claim:sha256-<hex>`, `claim` is the bare content address it ends with. The check that follows accepts either spelling deliberately. |
| `resolver/src/authority.ts` — `readCandidates`, `dereferenced`, `types` | `entry.id`, `body.entity.id` | Not KGP records. These read an **OpenRefine reconciliation** response (KINP §4.5) and a KINP authority's dereference; `id` is that contract's key. A different contract that happens to share a field name. |
| `console/src/kcs/*`, `studio/src/*` | `ExchangeRecord.refs` (was `ObservedSpan.entities` until KCS 0.4.0 §9 named the field) | Not KGP records: a list of KINP id **strings** an exchange touched, not §2 entity records. Named here because `.entities` greps alike — and §9(b) spells it `refs`, which does not. |
| `schemas/src/validator.ts` | validates a pack against the vendored koine schema | Reads no identifier; the schema's `required` already rejects an entity with no `csid`. |

---

## 3. The guard — the class is now a compile error

Fixing instances leaves the next one free to happen. `EgressBearing` used to be one interface
carrying **both** `id?` and `csid?`, which is precisely what made `pack.entities[0].id` type-check
and produce nothing. It is now a union of two shapes, split by identifier key:

- `CsidBearing` — `entities`. **Has no `id` field at all.**
- `IdBearing` — `assertions`, `links`, `provenance`. Has no `csid`.
- `PackRecordShapes` binds each section to its shape, and `PACK_ID_KEYS` is
  `satisfies { [S in PackSection]: keyof PackRecordShapes[S] }` — so the key table and the record
  types cannot drift apart.

Reading the wrong key no longer compiles, in either direction. `schemas/src/axes.test.ts` pins that
with four `@ts-expect-error` cases; re-widening `CsidBearing` with an `id` field turns the `tsc`
gate red on three of them, so the guard is enforced by the gate rather than by this page.

The one place that may still index a record by a computed key is `packRecordId`, which owns the
mapping and carries the module's only cast.

---

## 4. What the sweep sends back to koine

**The entity key is not ambiguous.** koine states it, requires it, and rules the alternative out by
name — the defect was agora not reading it, not koine not writing it. Nothing to raise.

**The `provenance` section's identifier is.** koine models a provenance record as a bare
`{"type":"object"}`: no key, no requirement, nothing. `PACK_ID_KEYS.provenance = 'id'` is therefore
**agora's own reading**, taken from what agora's producer (`@agora/knowledge`'s `PackAgent`)
happens to emit — and both §7.2 reports now name provenance records by it. A conformant peer that
keys its provenance records differently gets a report naming a column it does not have, which is
the same operator-facing failure agora:83 fixed, arriving from the other direction.

That is a contract gap, not an agora bug, so it is **recorded, not patched**:
[the uncontracted-surfaces register](uncontracted-surfaces.md) §1.6, under BELONGS IN KOINE. koine
specifies, agora implements ([ADR-0001](https://github.com/danieldekerlegand/koine/blob/main/decisions/ADR-0001-control-plane-topology.md));
an implementation that repairs a contract gap locally has forked the contract and told nobody.

---

## Maintenance rule

Same as the other registers: when koine folds §1.6, this page's §4 keeps its entry and gains the
clause that closed it. §2's "checked and correct" rows are deleted only when the site is — a row
that vanishes silently is how a reader loses the ability to tell a sweep from a guess.
