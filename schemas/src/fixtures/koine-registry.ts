/**
 * A snapshot of the real koine relation registry, for tests only.
 *
 * GENERATED — do not edit by hand. Regenerated verbatim from the koine sibling checkout by
 * `schemas/scripts/regen-koine-fixture.mjs` (`npm run -w @agora/schemas regen:koine-fixture`).
 * That regenerator is the ONLY supported way to refresh this fixture: a second AUTHORED copy of
 * the registry is how the registry forks (ADR-0001 — koine specifies, agora implements; agora
 * holds the tooling, not a copy), so the snapshot is derived from koine and never pasted in.
 *
 * The vocabulary lives in koine and is fetched over the wire (`relation-registry.ts`);
 * nothing in `@agora/schemas`'s library surface reads what is here, and this module is exported
 * as `@agora/schemas/fixtures` (never from `./index.ts`) so it cannot become the vendored second
 * copy the registry exists to prevent. It is here because the validator has to be tested against
 * the *real* registry — a hand-written sample proves only that the validator accepts hand-written
 * samples.
 *
 * To refresh after a koine bump: run the regenerator. `--check` mode (`npm run -w @agora/schemas
 * regen:koine-fixture:check`) fails when the committed snapshot has drifted from koine.
 */
import mapping from './koine-registry/predicate-mapping.json' with { type: 'json' };
import type { VocabularyFile } from '../registry-schema.ts';

/** A sample bridge mapping: koine's last published one with one project renamed, typed as unknown. */
export const KOINE_PREDICATE_MAPPING: unknown = mapping;

const CORE_RELATIONS = `relation	arity	arg_roles	arg_types	symmetric	tier	domain	inverse	description
same_as	2	a|b	id|id	true	grounding-only	core		Identical referents; licenses fact transfer across the two ids (KINP §4.3)
based_on	2	derived|source	id|id	false	grounding-only	core		Lineage only; does NOT license fact transfer (the fiction→real firewall, KINP §4.3)
exact_match	2	a|b	id|id	true	grounding-only	core		Identity anchor to an external authority id (e.g. →wikidata:ent:q517)
part_of	2	part|whole	id|id	false	horn-safe	core	has_part	Mereological containment
instance_of	2	instance|class	id|id	false	horn-safe	core	has_instance	Type membership
co_occurs	2	a|b	id|id	true	grounding-only	core		Untyped co-occurrence of two entities
derived_from	2	derived|source	id|id	false	grounding-only	core		General derivation lineage
retracts	2	retraction|target	id|id	false	grounding-only	core		Lifecycle: withdraws a prior claim (KINP §4.2; additive, never deletes)
supersedes	2	newer|older	id|id	false	grounding-only	core		Lifecycle: replaces a prior claim with a newer one (KINP §4.2)
retrains	2	newer|older	id|id	false	grounding-only	core		Lifecycle: a re-train over the same pinned inputs mints a NEW model entity that retrains an earlier one (KFT §5.2); never a content-address id collision
continues	2	newer|older	id|id	false	grounding-only	core		Lifecycle: a resumed training leg continues the interrupted leg it picks up from (KFT §3.4/§5.2); never a re-train from scratch (retrains) and never a replacement (supersedes)
located_in	2	entity|place	id|id	false	horn-safe	core	contains	Spatial containment: an entity is located in a place (positional, NOT mereological — cf. part_of)
descended_from	2	descendant|ancestor	id|id	false	horn-safe	core	ancestor_of	Genealogical/lineal descent (person, culture, language); the ancestor closure is one Horn rule
caused_by	2	effect|cause	id|id	false	horn-safe	core	causes	Event causality: the effect event happened because of the cause event
world_aligns_with	2	a|b	id|id	true	grounding-only	core		Two WORLD ids denote the same context (KINP §4.2/§5); NOT inheritance-as-identity and never fact transfer — the §4.3 firewall is unaffected. Minted for federation (MA-4) rather than widening same_as, whose signature is immutable
`;

const CINEMATOGRAPHY_RELATIONS = `relation	arity	arg_roles	arg_types	symmetric	tier	domain	inverse	description
cine:shows	2	shot|subject	id|id	false	grounding-only	cine		A shot depicts a subject entity
cine:scene_of	2	shot|scene	id|id	false	grounding-only	cine	has_shot	A shot belongs to a scene
cine:says	2	speaker|utterance	id|string	false	grounding-only	cine		A speaker delivers an utterance (dialogue/narration)
cine:reads	2	frame|text	id|string	false	grounding-only	cine		Text (OCR/on-screen) read from a frame
cine:commands	2	commander|force	id|id	false	grounding-only	cine		Narrative: an entity commands a force (pressure-test example)
`;

const EVAL_RELATIONS = `relation	arity	arg_roles	arg_types	symmetric	tier	domain	inverse	description
eval:evaluated_by	2	artifact|evaluator	id|id	false	grounding-only	eval		An artifact was assessed by an evaluator — the fact that an evaluation happened, never its outcome (no score; see docs/reference/eval-relation-domain.md §7)
eval:verdict_of	2	verdict|artifact	id|id	false	grounding-only	eval		A verdict entity is an assessment about an artifact — aboutness, not lineage (cf. derived_from, which is what crosses without it)
`;

const MEDIA_RELATIONS = `relation	arity	arg_roles	arg_types	symmetric	tier	domain	inverse	description
media:derived_from	2	derived|source	id|id	false	grounding-only	media		B is a transcode/re-encode/render of A; B is its own asset (KMI §3)
media:variant_of	2	variant|source	id|id	false	grounding-only	media		B is a rendition of A at a different resolution/format/bitrate
media:excerpt_of	2	excerpt|source	id|id	false	grounding-only	media		B is a time/space sub-range of A (clip/crop/thumbnail); cut range on B's asset envelope
media:perceptual_match	2	a|b	id|id	true	grounding-only	media		Perceptual same-content signal (probabilistic); NEVER identity (KINP delta E)
media:mentions	2	asset|entity	id|id	false	grounding-only	media		An asset's text/transcript/caption refers to an entity by name — reference, not depiction (cf. cine:shows)
`;

const SOCIAL_RELATIONS = `relation	arity	arg_roles	arg_types	symmetric	tier	domain	inverse	description
soc:parent_of	2	parent|child	id|id	false	horn-safe	soc	soc:child_of	Biological or adoptive parentage; the transitive ancestor chain is descended_from
soc:spouse_of	2	a|b	id|id	true	horn-safe	soc		Marriage or partnership between two persons (symmetric — operands sorted before hashing)
soc:employed_by	2	employee|employer	id|id	false	horn-safe	soc	soc:employs	A person is employed by a business or organisation
soc:resides_in	2	resident|residence	id|id	false	horn-safe	soc	soc:houses	A person dwells at a residence (occupancy, not mere position — cf. located_in)
`;

/** The vocabulary files, core first — the order the loader fetches them in. */
export const KOINE_VOCABULARY: readonly VocabularyFile[] = [
  { path: 'registry/relations.tsv', text: CORE_RELATIONS },
  { path: 'registry/relations/cinematography.tsv', text: CINEMATOGRAPHY_RELATIONS },
  { path: 'registry/relations/eval.tsv', text: EVAL_RELATIONS },
  { path: 'registry/relations/media.tsv', text: MEDIA_RELATIONS },
  { path: 'registry/relations/social.tsv', text: SOCIAL_RELATIONS },
];
