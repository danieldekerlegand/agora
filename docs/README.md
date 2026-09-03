# agora documentation

> **Status:** Current · **Updated:** 2026-08-18 · **Owner:** agora

**agora** is the runtime commons implementing koine's contracts — the provider-router (LLM gateway, which dials for itself and fronts no gateway), the KCB discovery registry, the KINP resolver, the conformance console, and a Rust data-translation engine. The Erlang router is canonical; the Python one remains as its executable spec.

The map. Structured per the ecosystem
[documentation standard](../../rosetta/docs/reference/documentation-standard.md) —
**a document not linked here does not exist**.

## Tutorials

*learning-oriented — a first success, start to finish*

- [Quickstart: install to first call](tutorials/quickstart.md)

## Guides

*task-oriented — how to do one thing*

- [Walkthrough: wiring a project into agora](guides/walkthrough-wiring-a-project.md)

## Reference

*information-oriented — what it is*

- [The local backend posture — bind, auth, and the default that is never inherited](reference/local-backend-posture.md)
- [Which modalities dial, and where — the live matrix](reference/live-modalities.md)
- [What the reference engine does not do — the gap to a general trainer](reference/reference-dpo-engine-gap.md)
- [What a real engine found in KFT's two-provider split — findings for koine](reference/kft-findings-for-koine.md)
- [What agora ships that koine does not specify — the sorted register](reference/uncontracted-surfaces.md)
- [`record.id` vs `csid` — every site that reads a pack record's identifier](reference/pack-record-identifier-sweep.md)
- [The emitted-exchange record — a draft ADR proposed to koine](reference/koine-adr-kcs-emitted-telemetry.md)
- [The dead-code inventory — every candidate, and the search that found it](reference/dead-code-inventory.md)
- [What the sweep could not decide — the undecidable list, and the limits of the method](reference/dead-code-undecidable.md)

## Explanation

*understanding-oriented — why it is this way*

- [How agora relates to existing tools](explanation/prior-art.md)
- [Spike — does LiteLLM cover the leaf gateway's needs?](explanation/spike-litellm-leaf.md)
- [Following a refused fine-tuning job across the boundary](explanation/refusal-handoff-lugh-to-agora.md)
- [The canonical router's transport — the LiteLLM-fronting question, closed](explanation/canonical-router-transport-decision.md)

## Decisions

*ADRs — numbered locally, immutable, superseded rather than edited*

- [agora ADR-0001 — the trainer dispatches a real engine, out of process, and refuses until one is configured](decisions/adr-0001-trainer-engine-out-of-process.md)

## Archive

***not current** — kept for the reasoning*

- [The LiteLLM dispatch adapter — what agora delegated, and what it kept](archive/litellm-dispatch-adapter.md)
- [Which provider-router behaviours must remain hand-built](archive/router-hand-built-behaviours.md)
