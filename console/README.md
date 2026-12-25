# `console` — the conformance console

The executor for **KCS** (`../../koine/specs/conformance-scenario.md`): it runs declarative
scenarios against the real commons and reports what it observed.

Per ADR-0001 decision 7 it is an **observer on real connections, not a hub**. It discovers
participants through the registry, opens the same direct links production opens, injects
requests, and records both directions. Inter-service traffic never passes through it — and
neither does anything else, because the console only ever dials on its own behalf.

## Layout

| Module | What it is |
|---|---|
| `src/kcs/runner.ts` | KCS §4: discover → run (`after`, `timeout_ms`) → evaluate → report |
| `src/kcs/link.ts` | the only module that dials; the §3 verbs against one participant |
| `src/kcs/standin.ts` | a fixture in place of a peer that has not adopted the bus (delta N) |
| `src/kcs/wire.ts` | how a plane-typed `invoke` becomes a request on a peer's own protocol |
| `src/kcs/facts.ts` | reading KGP claims / KMI assets / KINP links off a response |
| `src/kcs/exchange.ts` | strict reader for the exchange record a participant emits, as koine ratified it (KCS 0.4.0 §9) |
| `src/kcs/evidence.ts` | what a record is worth against an outcome the runner saw itself (KCS §5.1) |
| `src/kcs/assertions.ts` | the §5 cross-plane vocabulary, compared with koine's text by the gate; the four that need KCS 0.5.0 report pending, and pending is never a pass |
| `src/kcs/extensions.ts` | the predicates §5 has no name for, one chapter per koine finding; the report marks each as a console extension |
| `src/kcs/log.ts` | the observation log — ids, summaries and plane-typed facts, never bytes |
| `src/kcs/bindings.ts` | `${step.path}` (delta M) |
| `src/kcs/outcome.ts` | step outcomes and the conformance report |
| `src/kcs/archive.ts` | the report's content address + the archive envelope (§4.4) |
| `src/kcs/scenarios/` | koine's thirteen pressure tests, encoded — replayed offline and deterministically by the gate |
| `src/live/peer.ts` | a stand-in recording **served** over a real socket: manifest, MCP and A2A surfaces, CAS/subscribe/emit |
| `src/live/run.ts` | the same encoded documents run over live links — crawl, dial, and the live-vs-standin record |
| `src/live/summary.ts` | how much of a suite was real: the live-vs-stand-in ratio, per scenario and over the suite |
| `src/live/evidence.ts` | the run written down — the committed artifact, addressed, and the one command that regenerates it |
| `evidence/kcs-live-run.json` | that artifact: participants, stand-ins, per-scenario verdict, `sha256-…` |
| `src/commons.ts` | bootstrap: crawl the providers into a registry, then run a scenario |
| `src/scenarios/` | the scenario documents themselves |
| `src/scenarios/library.ts` | the library the UI lists and runs from |
| `src/manual/catalogue.ts` | what the registry advertises, arranged to browse; the port-driven form |
| `src/manual/request.ts` | a hand-composed request, compiled to a one-step scenario |
| `src/manual/Explorer.tsx` | the manual composer UI |
| `src/manual/examples.ts` | requests the scenarios already make, to start one from |
| `src/monitor/monitor.ts` | the passive watch: subscribe to what providers publish, never dial |
| `src/monitor/feed.ts` | the observation log projected into filterable fabric events |
| `src/monitor/Monitor.tsx` | the live feed UI |
| `src/manual/Answer.tsx` | what a hand-composed request got back, word for word |
| `src/report/` | the library list, the report, its map of the run, and the observation timeline |
| `src/App.tsx` | the UI: the three pages, and what each of them runs |

All six §3 verbs execute: `invoke` and `resolve` on the control/identity planes, and
`fetch` / `subscribe` / `emit` on the data planes — a CAS GET by asset id, a delta stream
(NDJSON, SSE, or a `frames` array), and a pack written into the fabric. A provider that
publishes no address for a verb gets a red step, never an invented endpoint.

**Assertions read the observation log, never generated text** (§7 Q2). `facts.ts` only
records what a peer stated in a KGP/KMI/KINP shape, so a provider that describes the right
answer in prose fails every predicate — which is what makes a scenario repeatable instead
of a snapshot of one sampling.

The scenario *document* types live in `@agora/schemas` (`scenario.ts`), not here: KCS §1 is
explicit that the format is a cross-cutting contract and only the runtime and UI belong to
agora.

## The report is content-addressed

§4.4 asks for a report that is "itself content-addressable and archivable", so every run is
archived under `sha256-…` over its own evidence (`kcs/archive.ts`) — the same hash discipline KGP
§3.2 mandates for a claim, and the same *split*: the address covers what was run, what was
concluded and what was observed, and excludes wall-clock time, durations and the mark on console
extensions. Three consequences, in order of how much they matter:

- **A re-run that observed the same fabric mints the same id**, so an archive dedups and an id
  that moved between two runs of one scenario is itself the finding.
- **An archive can be challenged.** `verifyArchive` re-derives the address from the archived
  report; a report whose verdict was edited afterwards no longer answers to its own name.
- **A run is citable** as one string that fixes the scenario, the participants, every assertion
  and the log slice under it.

That determinism is only as strong as the scenario's own (§7 Q2): the log's `detail` summaries
are inside the address, so a scenario that recorded generated text into one would mint a fresh
id every run. Assertions read plane-typed facts rather than model output for exactly this
reason — a report id that will not settle is a scenario asserting something non-deterministic.

## Running it

```
npm run dev -w @agora/console     # against a live provider-router on 127.0.0.1:8000
make check-console                # lint + typecheck + tests, then opens the page in Chrome
```

A router refuses requests from web pages it was not told about, so start it with this page's
origin listed. Either of these, from the repo root:

```
cd provider-router-erl && AGORA_ALLOWED_ORIGINS=http://localhost:5173 AGORA_PROVIDER_PORT=8000 \
  rebar3 shell

AGORA_ALLOWED_ORIGINS=http://localhost:5173 uv --project provider-router run agora-provider-router
```

The tests need no router. They replay `src/fixtures/provider-router.session.json` — a
**capture** of the real zero-spend router, which `provider-router/tests/test_conformance_fixture.py`
asserts is still current. The replay refuses any request the capture does not cover, so the
console has to build the request the router was actually asked; regenerate the capture with
the command in that test's failure message rather than editing it.

## The UI

Three pages over one engine, in light and dark. The **scenario library** (Scenarios) runs the scenario you
pick, or all of them, and keeps each result; the **capability explorer** (Explorer) composes a single request
by hand; the **fabric monitor** (Monitor) drives nothing at all and watches.

A scenario's report opens on whether it held. Under that is a map of the run: a line for each
participant, a column for each step, and a square for each check. Pick a check and the steps whose
traffic it rests on stay lit; pick a step and you see what was recorded, what it answered, and
which checks rest on it. **Everything recorded** is the whole observation timeline, each entry
stamped with its time, participant, plane and the KINP ids it touched.

The look, the theme switch and the way ids and JSON are written come from `@agora/studio/ui`, so
the two pages are restyled in one place.

The library carries the scenario *documents*, not descriptions of them, so a scenario that
stopped parsing is a red gate rather than a menu item that fails when somebody clicks it. The
stand-in fixtures a library scenario names are the ones this package ships, so picking one in
the browser runs exactly what the gate runs — and a participant that has adopted the bus is
dialed for real either way, because the runner prefers a live registration over a fixture.

## What ships, and what is next

- **`kcs:provider-router-roundtrip`** — a completion served by the zero-spend tier under a
  ceiling of zero budget units, with the resolved tier and cost surfaced in the UI. Live.
- **`kcs:sample-pipeline`** — a **neutral sample** over three generic peers (`producer` →
  `processor` → `curator`): the producer publishes a world-scoped claim and a `based_on` link
  into the baseline world, the processor ingests a recording of that world and extracts
  knowledge from it, the curator reconciles and answers queries in both worlds. It asserts the
  identity firewall (KINP §4.3/§5) — world-scoped claims, `same_as`-vs-`based_on` across
  worlds, cross-producer dedup, an immutable-claim retraction — plus a `source_world` that
  travels with the asset and a fork that overrides a baseline fact. None of the three has
  published a manifest, so all three run as stand-ins (delta N) and the report says `stubbed`;
  the runner prefers a live registration over a fixture, so adoption deletes fixtures rather
  than rewriting the scenario.

Both are in the library and runnable on demand from the UI, alongside the thirteen koine
encodings below — **fifteen scenarios in total**. `SCENARIO_LIBRARY`
(`src/scenarios/library.ts`) is the enumeration of record: it spreads the encodings rather than
restating them, so the menu and the count gate cannot disagree.

> **Correction (2026-09-03) — this file said koine's pressure tests numbered "seven", in three
> places.** They numbered seven when `chief/75` encoded the first batch; `coverage.test.ts` now
> asserts `KOINE_SCENARIOS.length` is **12**, and `timing.ts`'s own doc comment already said
> twelve. The measured ~10 ms figure was re-read against `timing.ts` and is unchanged — it is
> the cost of the whole suite, not of seven of it. `DESIGN.md` and
> `docs/guides/walkthrough-wiring-a-project.md` each carried a second copy of the shipped-scenario
> list; both now point here.

> **Re-measured (2026-09-12) — thirteen, and the count moved because koine's directory did.**
> `koine/scenarios/` gained `kft-audio-modalities.md`, the two audio modality rows walked end
> to end, and koine filed its own **DR-14** on the day the file landed: the encoding was
> missing, it was downstream work under ADR-0001, and `coverage.test.ts`'s set-equality would
> stay red until one landed. It landed on `chief/910-…` as `kcs:audio-modalities`. All six of
> that leg's findings (**AU-1…AU-6**) are **open**, so the encoding asserts only what held and
> names, per finding, the clause that makes the rest unassertable — the inverse of the DR-7 /
> DR-8 hazard, which is an encoding that predates its fold returning green over a subset
> nobody can see is a subset.

### The encoded koine pressure tests — `src/kcs/scenarios/`

koine's thirteen hand-walked pressure tests (`koine/scenarios/*.md`) are encoded here as KCS
documents, one file each, and **replayed by the gate**. koine holds the prose and stays the
source of truth; this half is the encoding, which cites it and never edits it.

| What holds them honest | Where |
|---|---|
| every prose document has an encoding — 0 skipped | `coverage.test.ts` (reads koine; SKIPS loudly with no sibling checkout) |
| the load-bearing invariants survive the encoding, cited to koine's own words | `invariants.ts` / `invariants.test.ts` |
| the assertions bite — at least one mutation per scenario, each caught by a *named* assertion | `mutations.test.ts` |
| every encoding replays green against its stand-ins | `scenarios.test.ts` |
| the same input replays byte-identically, three consecutive runs, no network | `determinism.test.ts` |
| the suite is in `make check` and cheap enough to stay there | `gate.test.ts` / `timing.ts` |

Replay is offline by construction (`replay.ts`): the fixtures are handed to the runner
directly and the HTTP seam throws, so a stand-in that went missing fails loudly instead of
dialling somebody. The clock is injected too — a fixed stamp and a counter — which is what
makes two runs of one document byte-identical and its report content-addressable (§4.4).
**Measured cost: ~15 ms for all thirteen, one sequential pass** (~90 ms cold or under load),
against a 2 s budget `gate.test.ts` prints on every run and fails on. That is why the suite
sits in the default gate rather than behind a flag: a conformance suite somebody has to
remember to run is prose again, with extra steps.

### Where the ecosystem's real scenarios live

The commons is public and ships the **agnostic KCS runner**, the neutral sample above and the
koine encodings — all of which are cast-neutral: their peers are generic roles
(`example:agent:*`, a producer, a processor, a curator) standing in for whoever plays them.
A particular *deployment's* conformance scenarios — its own participants, worlds and fixtures —
live in the **private `legacy` integration repo** (`scenarios/`, with `scenarios/fixtures/`).
They are loaded from there and run against the same runner, unchanged: nothing in `kcs/` knows
a cast. Add a deployment scenario there, not here — a scenario bundled into this package puts
that deployment's cast into a public runtime.

## Manual mode — the capability explorer

"Postman for the fabric": browse what the registry advertises — providers, their capabilities,
each capability's plane-typed ports, the address it is dialed at and what it is projected to
cost — pick one, fill in a form, and send. No scenario file.

The whole of its runtime is `manualScenario`, which compiles what was composed into a
**one-step `ScenarioDocument`** and hands it to the same `runConformance` the library uses. So
discovery is the registry's, the connection is `kcs/link.ts`'s direct one, and the exchange
lands in the same observation log under the same report — routing, resolved tier, cost, and the
grant outcome all render in the views a scenario's do. A manual mode with its own client would
be a second implementation of ADR-0001 decision 7, and the one no scenario keeps honest.

Four things fall out of that design, and each is a decision rather than an accident:

- **The form is generated from the port schema** (`fieldsFor`), one field per declared input
  port, labelled with the port's own type vocabulary. Whether a field takes JSON or a KINP id
  comes from the port's plane: entity and media ports reference, because KCS §3 says payloads
  "reference things by KINP id … never inline blobs".
- **Nothing is prefilled until you ask.** A skeleton payload is a guess at what the operator
  meant, and the console would then be observing traffic it half-authored. What it does offer
  (`src/manual/examples.ts`) is the requests the library's own scenarios make: picking one fills
  the form with it, and you still press Send.
- **The compiled scenario carries no assertions.** A manual call proves the call went through,
  not that the fabric holds any property — green here means "the peer answered". Asserting more
  than that is what the library is for.
- **Only `invoke` / `fetch` / `resolve` are offered.** `emit` and `subscribe` write to, or hold
  open, somebody else's plane; neither is a thing to do from a form with no scenario recording
  what it meant.

Stand-ins are browsable too, and stamped everywhere their name appears. A peer that has not
adopted the bus has no registration, so without that an operator could not see the shape of a
capability until its provider shipped it — and a registration always beats a fixture of the
same identity, the same preference the runner makes.

## The live fabric monitor — passive mode

The other two panels *drive* the fabric. This one watches it: a live feed of events crossing the
commons **whether or not this console caused them**, filterable by world, plane, participant and
time, every row linked to the KINP ids it touched.

It works by being a **consumer**, not a tap. KCB §4's `subscribe` is a first-class verb — register
for a world or a capability, receive KGP deltas (KGP §6) and media events as they occur — so the
monitor registers like any other consumer and renders what arrives. It has exactly one verb
(`describeMonitor().verbs`, asserted against the class's own methods), and it is `subscribe`.

While it is live it reads its streams again every five seconds, and it goes live by itself only when
at least one of them is a real peer rather than a recording. It pauses itself after ten minutes, so a
forgotten tab stops asking. A record that comes back unchanged stays one row that says how many times
it was read.

The reason it cannot simply be "show me everything" is ADR-0001 decision 7. A passive observer may
not read the wire between two other peers; that is precisely the payload-aware proxy this topology
exists to avoid. So coverage splits:

- **Data plane — complete today, no new contract needed.** Every delta or media event a producer
  publishes to its subscribers reaches the feed, no matter which platform triggered the work.
- **Control plane — only what a participant *emits*.** An `invoke` between two other peers is visible
  only if one of the two publishes a record of it on a stream the console watches (`kcs/exchange.ts` reads
  those as `control`-plane rows). **An exchange neither side records is simply absent at the
  invoke level** — the monitor says so per source rather than showing an empty view that reads
  like "no invocations happened".

The shape a provider publishes is koine's: KCS 0.4.0 §9, the exchange record, which began as
[agora's own proposal](../docs/reference/koine-adr-kcs-emitted-telemetry.md). A frame is a record
only when it says `kind: "exchange"`, so a KGP delta is never re-read as an invocation. Emitting
one is optional: §9(a) says a provider that emits none is fully conformant, and the monitor
records that it is absent at the invoke level instead of inferring a control-plane event.

Watch targets are configured, not discovered by accident: registrations that publish a `subscribe`
address, plus the fixtures in `src/fixtures/monitor/` for the peers that have not adopted the bus
(a registration always wins over a fixture of the same identity). `monitor/processor.json` emits
exchange telemetry and `monitor/producer.json` does not — so the documented limitation is on screen,
not only in this file. A provider that publishes no subscribe address is listed as unwatchable
rather than dialed at a guessed URL.

Sweeping again appends to the same observation log, so the feed accumulates and `since` filters
against real elapsed observation rather than the last button press. No report is produced: nothing
was asked of the fabric, so there is nothing to conform to — only what was seen.

## Over live links — `src/live/`

The replay path (`src/kcs/scenarios/replay.ts`) hands the runner bundled fixtures and a
`fetch` that throws. That proves the encoding is **well-formed**; it cannot prove the fabric
holds, because nothing in a replay ever opens a connection.

`src/live/` runs the **same documents, unedited**, against participants that are really
listening. `startPeer` serves a delta-N stand-in recording over a real socket — a
`/.well-known/agent-card.json` for the crawl (KCB §3), an MCP `initialize` → `tools/list`
→ `tools/call` surface *or* an A2A agent-card → `message/send` one, and the CAS / subscribe
/ emit addresses for the data-plane verbs. `runLiveScenario` then crawls each peer for real,
lets `wireFor` pick the protocol off the manifest it fetched, and reports which participants
were **live** and which were **standin**, with the address dialed and the time it took.

Promoting a participant is `promoteStandins(scenario, [identity])`: what a peer serves when
it goes live is what its recording already said it answers. No scenario is edited and no
second fixture format exists — which is delta N's promise ("the day the peer adopts the bus
the scenario is unchanged") made executable rather than asserted.

**A live run never degrades to a fixture.** That is the one outcome this path exists to
prevent, because it makes an unrun suite look green, so it is closed from three sides: the
pre-flight crawl throws `UnreachableParticipantError` naming the participant and the address;
the fixture loader refuses the recording of any participant declared live; and the report's
own `participants` are re-checked afterwards. `transportFailures` counts steps against a live
peer that did not pass — a refusal the document asked for is not one of them.

What this is **not** is the participant's own implementation. A peer that has not adopted the
bus still has not adopted it; what these runs put under test is the *fabric* — real
discovery, a real manifest, a real handshake, a real refusal — not somebody's inference.

### How much of it was real — `src/live/summary.ts`

`runLiveSuite({ scenarios, cast })` runs the whole encoded suite with the **cast** listening
and everyone else stood in for, and `formatLiveSummary` prints the ratio on the first line.
The cast is a list of identities and nothing else: promoting a peer is a change to *who is
running*, never to what is encoded, which is the property `summary.test.ts` checks by running
`kcs:format-stress` both ways and comparing the document byte for byte before and after.

The reporting rules are the point, not the formatting:

- **Every stand-in is labelled** with the delta-N recording that drove it. A record that
  cannot say how it was reached — live with no address, stood in with no fixture — is an
  `UnlabelledParticipantError`, because an unlabelled slot is the slot a reader assumes was
  real.
- **The ratio is a field.** `coverage` counts participant *slots* live against stood in, per
  scenario and over the suite, and `participants` tallies each identity across both.
- **`livePass` means every slot was live and green.** A suite driven entirely by recordings
  reports `no-live-links` and `livePass: false` even when every step passed — that run proves
  the *encoding*, which is the replay path's claim, and it must not be citable as proof that
  the fabric holds.

### The result, written down — `evidence/kcs-live-run.json`

A result that exists only in a terminal is not evidence. koine's ratification gate promotes
`candidate → ratified` on the **machine-replayable** pass of a pressure test, so what it cites
has to be a file: which participants listened, which were delta-N recordings, what each encoded
scenario concluded, and how to produce it again.

```
node console/src/live/evidence.ts            # regenerate  (make kcs-evidence)
node console/src/live/evidence.ts --check    # stale?      (make check-kcs-evidence)
```

Two properties make it citable rather than decorative:

- **It is content-addressed over what it observed** (`evidence_id`, the same `sha256-` discipline
  and the same split as a report's — wall-clock is excluded, because two runs that observed the
  same fabric are the same evidence). So the artifact can be *challenged*: an edited verdict no
  longer answers to its own name.
- **Stale is detectable.** `--check` re-runs the suite and compares the address, so a committed
  result that no longer describes what the suite does is a failure with the drift named, not a
  file with an old date on it. `src/live/evidence.test.ts` runs that check inside
  `make check-console`, which is what keeps the artifact current rather than merely committed.

Per ADR-0001 the flow is one-way: agora runs the suite and writes this file, koine reads it. The
writer resolves its target from its own module location and refuses any path outside this
package, so a regeneration cannot reach a sibling checkout — evidence flows back by being
citable, never by being pushed.

### On stand-in fixtures

`src/fixtures/<scenario>/<peer>.json` are **fabric-shaped** — KGP delta packs, KMI
envelopes and KINP links exactly as the specs write them — and are read through the same
`facts.ts` extraction as live traffic. A fixture in console-flavoured JSON would make a
green run meaningless. The ones bundled here are the neutral sample's; a deployment's own
fixtures live beside its scenarios in the private `legacy` repo.

A fixture may also declare the **`manifest`** its peer has not published (KCB §2) — see
`src/fixtures/sample-provider.json`. Without it a stand-in covers only the data planes, and
the control plane — path planning — would be unassertable for every peer off the bus. The
runner indexes those manifests into an index built for the run and discarded with it, never
into the registry other peers query: it may describe a route, and nobody may dial it.

Each scenario's assertions are paired with the injury they are supposed to catch (see
`sample-pipeline.test.ts`): damage one fixture field — drop an asset's `source_world`,
reconcile into `same_as` instead of `based_on`, leak one scoped-world claim into a baseline
answer — and the run must go red on exactly the assertion that names that property. A
conformance scenario that cannot fail is a demo.
