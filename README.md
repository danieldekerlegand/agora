# agora

> A ready-to-run toolkit for connecting independent AI systems: an OpenAI-compatible model
> gateway, a service-discovery registry, an identity resolver, a data translator, and a
> conformance tester.

<!-- roadmap:start -->
<!-- Rendered from .github/roadmap/roadmap.json by scripts/roadmap-tracker.mjs; do not edit by hand. -->
## agora — roadmap and loop tracker

The runtime commons that implements koine's contracts. The build programme is finished (45 tasklists); what is left is getting main green against koine again, catching up all six koine pins, a set of rosetta-recommended drop-in replacements, trainer depth, and a UI gauntlet on Studio and the console.

**29 of 88 items done** — 47 todo · 1 in-progress · 2 review · 6 decision owed · 1 blocked · 2 parked · 29 done. *Updated 2026-12-25 10:25.*

<img src=".github/roadmap/overall.svg" width="640" alt="29 of 88 items done">

*One segment per item: green done · striped blue in progress · purple in review · amber decision owed · red blocked · light grey parked · grey not started.*

### Where things stand

| Loop lane | Status | Working on | Round | Harness · machine | Updated | Latest |
|---|---|---|---|---|---|---|
| Backlog waves 2–4, then the UI track | ▶ active | `console-wow` | 1 | claude-code · cloud session | 2026-12-25 10:25 | The conformance console is redesigned; two judges are scoring the screenshots without knowing which is new. |

**Waiting on the operator:** `licence-reconcile` Pick Apache-2.0 or MIT and align the five MIT sub-manifests (one is on PyPI) · `req-llm-breadth-call` Adopt req_llm or keep hand-written codecs: record the breadth decision · `gpu-trainer-funding` Fund a GPU deployment for the large-scale trainer tier, or defer it for good · `koine-proposals-handoff` Send the uncontracted surfaces (run-evidence doc first) and KFT K-1…K-6 to koine · `studio-console-merge` Keep Studio and the console separate, or merge them into one shell · `adopt-replace-list` Approve rosetta's replace list (Hono, zod, axum, OTP json, csv, one path search)

**Recently done:** `subscribe-idle-cutoff` (2026-12-25) · `studio-demo-build` (2026-12-25) · `koine-0-6-catchup` (2026-12-25) · `held-schema-copies` (2026-12-25) · `registry-mapping-address` (2026-12-25)

| Wave | Theme | Focus | Progress |
|---|---|---|---|
| 0 | Shipped | The last tasklists merged, kept as the record | <img src=".github/roadmap/wave-0.svg" width="220" alt="5 of 5"> 5 / 5 |
| 1 | Decisions owed | Operator calls that gate later waves | <img src=".github/roadmap/wave-1.svg" width="220" alt="0 of 6"> 0 / 6 |
| 2 | Truth and green | Main red against koine HEAD; stale rows; Studio bugs filed as issues | <img src=".github/roadmap/wave-2.svg" width="220" alt="12 of 14"> 12 / 14 |
| 3 | koine catch-up | Close the pins agora declares as lags | <img src=".github/roadmap/wave-3.svg" width="220" alt="11 of 42"> 11 / 42 |
| 4 | Replace hand-rolled parts | rosetta's adopt list: Hono, zod, OTP json, axum, csv | <img src=".github/roadmap/wave-4.svg" width="220" alt="0 of 7"> 0 / 7 |
| 5 | Trainer and router depth | The engine-gap page and the codec breadth | <img src=".github/roadmap/wave-5.svg" width="220" alt="0 of 7"> 0 / 7 |
| 6 | UI gauntlet | Studio and the console, iterated until a blind judge is wowed | <img src=".github/roadmap/wave-6.svg" width="220" alt="1 of 5"> 1 / 5 |
| 7 | Later | Triggers and long-horizon rows | <img src=".github/roadmap/wave-7.svg" width="220" alt="0 of 2"> 0 / 2 |

### Before / after

**`studio-wow`** — 24 participants with something wrong: before, and after round 5 with the failed calls picked out

| Before | After |
|---|---|
| <img src=".github/roadmap/shots/studio-wow/before-long.jpg" width="400" alt="before"> | <img src=".github/roadmap/shots/studio-wow/round-5-failed.jpg" width="400" alt="after"> |

**`studio-wow`** — Following one call: the page before any of this work, and after round 5

| Before | After |
|---|---|
| <img src=".github/roadmap/shots/studio-wow/before-light-1440.jpg" width="400" alt="before"> | <img src=".github/roadmap/shots/studio-wow/round-5-message.jpg" width="400" alt="after"> |

**`studio-wow`** — The same for a reader whose system is dark: there was no dark theme

| Before | After |
|---|---|
| <img src=".github/roadmap/shots/studio-wow/before-dark-1440.jpg" width="400" alt="before"> | <img src=".github/roadmap/shots/studio-wow/after-dark-1440.jpg" width="400" alt="after"> |

<details><summary><b>Every item, by wave</b></summary>

| Wave | Item | What | Status | Category | Comes from |
|---|---|---|---|---|---|
| 0 | `local-tier-demand` | A request can demand a local tier and is refused rather than downgraded | done | feature | tasks/chief/completed/87 |
| 0 | `router-streams` | The router streams an OpenAI-shaped SSE completion | done | feature | completed/86-the-router-streams-a-completion |
| 0 | `kcs-encodings-910` | DR-7/DR-8/DR-14 encodings; KCS 0.4.0 exchange and evidence; KFT 0.8.0 / KGP 0.6.0 pins | done | unblock | completed/910 |
| 0 | `reference-dpo-engine` | A small job gets a real out-of-process DPO engine | done | feature | completed/85 |
| 0 | `studio-60-66` | Studio: shell, topology, health, animated messages, analytics, spec viewer, examples | done | feature | completed/60–66 |
| 1 | `licence-reconcile` | Pick Apache-2.0 or MIT and align the five MIT sub-manifests (one is on PyPI) | decision | fix | rosetta DECISIONS (agora); verified in tree |
| 1 | `req-llm-breadth-call` | Adopt req_llm or keep hand-written codecs: record the breadth decision | decision | replace | ROADMAP Phase B |
| 1 | `gpu-trainer-funding` | Fund a GPU deployment for the large-scale trainer tier, or defer it for good | decision | unblock | ROADMAP Phase A |
| 1 | `koine-proposals-handoff` | Send the uncontracted surfaces (run-evidence doc first) and KFT K-1…K-6 to koine | decision | unblock | docs/reference/uncontracted-surfaces.md, kft-findings-for-koine.md |
| 1 | `studio-console-merge` | Keep Studio and the console separate, or merge them into one shell | decision | feature | backlog scan 2026-12-23 |
| 1 | `adopt-replace-list` | Approve rosetta's replace list (Hono, zod, axum, OTP json, csv, one path search) | decision | replace | rosetta DECISIONS (agora) |
| 2 | `merge-koine-catchup` | Merge feat/pl-agora-koine-catchup: provenance re-copy, KGP held 0.6.0, KCB declared 0.5.9<br>*Accepted by the operator 2026-12-25.* · rounds 7 → 8 → 8 → 8 → 8 | done | fix | origin/feat/pl-agora-koine-catchup |
| 2 | `ci-gates-for-real` | Hosted CI runs the real gates (24/24 runs failed; OTP missing in CI)<br>*Accepted by the operator 2026-12-25.* · rounds 7 → 8 → 8 → 8 → 9 | done | fix | rosetta gauntlet-loops/agora.md |
| 2 | `roadmap-reconcile` | Mark the 87 row done; record counts 42→45; dates<br>*Accepted by the operator 2026-12-25.* · rounds 5 → 7 → 8 → 8 → 6 | done | fix | ROADMAP.md |
| 2 | `readme-status-stale` | README Status still calls the telemetry reader provisional; console README lists spans.ts as proposed<br>*Accepted by the operator 2026-12-25.* · rounds 6 → 8 → 8 → 8 → 6 | done | fix | README.md, console/README.md |
| 2 | `claude-md-coauthor` | CLAUDE.md commit co-author line is stale<br>*Done when: no instruction names a model version for the commit trailer.* · rounds 9 → 9 | done | fix | CLAUDE.md |
| 2 | `prior-art-reverify` | 90-day prior-art re-check (due 2026-11-11); triage the 11 watched gateways<br>*The operator sent it back for another review on 2026-12-25. Every review so far found a wrong fact about another gateway; the last corrections need checking.* · rounds 5 → 5 → 6 → 6 → 6 | todo | fix | ROADMAP Ongoing; rosetta COMPETITORS |
| 2 | `studio-endpoint-transports` | Studio: endpointFor sees only mcp/a2a, so other transports read 'unwatchable'<br>*Accepted by the operator 2026-12-25. Known gap: endpoints given in config are ignored for a peer the index holds without any.* · rounds 6 → 6 → 6 → 6 → 8 | done | fix | issue #1 |
| 2 | `studio-outage-reclassified` | Studio: a peer that goes down becomes 'unknown' after re-discovery and leaves no trace<br>*Accepted by the operator 2026-12-25. Known gap: two links that came apart can show the same text.* · rounds 5 → 5 → 6 → 6 → 6 | done | fix | issue #2 |
| 2 | `studio-link-vs-callee` | Studio: a connection reads 'up' when only the callee answers<br>*Done when: no row's status can be read as a claim about the dialer or the link.* · rounds 8 → 8 → 8 → 9 → 9 | done | fix | issue #3 |
| 2 | `studio-visibility-vocab` | Studio: tell a deliberately closed peer from one that is down<br>*Accepted by the operator 2026-12-25.* · rounds 6 → 8 → 8 → 8 → 9 | done | feature | issue #4 |
| 2 | `trainer-unlabelled-input` | Trainer: an unlabelled base, pack or media input is skipped by the licence union, and all-unlabelled reads as public-domain<br>*Done when: an input with no licence counts as the most restrictive class at admission, a deployment's allowlist refuses it by name, and the model's lineage says a licence was missing instead of omitting it.* · rounds 7 → 6 → 8 → 9 → 9 | done | fix | found by agora-main (resolve.py union_license, licensing.py union_class) |
| 2 | `litellm-extra-in-ci` | Run the Python router's 20 [litellm] tests somewhere: no gate installs the extra, so they always skip<br>*The operator sent it back for another review on 2026-12-25. The tests run in the gate and none skips. The last three fixes, for a key leak and ways past the ceiling, need a fresh review.* · rounds 6 → 6 → 4 → 6 → 6 | todo | fix | found by agora-main |
| 2 | `ci-skip-check-test` | Test check-no-skips.mjs against one line per skip form; add a scheduled CI run so koine moving turns main red by itself<br>*Done when: each skip form the script claims to catch has a test that fails without it, and main is checked daily without a push.* · rounds 8 → 9 → 9 | done | fix | ci-gates-for-real round 5 |
| 2 | `koine-0-6-catchup` | make check is red against koine again: koine merged new versions of all six specs on 2026-12-25<br>*Accepted by the operator on 2026-12-25 after five rounds (7, 9, 8, 9, 8). make check and hosted CI pass against koine 2dd5c96; all six pins are held with reasons, and the seven schema copies are held with them. The last fix, to claims_converge, had no review of its own.* · rounds 7 → 9 → 8 → 9 → 8 | done | fix | hosted CI on 7a7930b |
| 3 | `kgp-0-7-licence-classes` | KGP 0.7: multi-class licence classifier and kgp:holdsLicenseClass (TS + Python)<br>*The licence part of KGP 0.8.1: a licence can be in several classes, from koine's policy file, in TypeScript and Python. See DECLARED_LAGS.kgp.* | todo | unblock | koine INT-8 |
| 3 | `kinp-0-5-activity-kind` | KINP 0.5: add the activity kind; stop minting run/ spellings<br>*Now against KINP 0.6.0: the activity kind, one §3.5 id grammar for reading and writing, the IRI form, and embedding_model checked. The pin moves in one change with KGP and KFT, whose schemas refer to each other. See DECLARED_LAGS.kinp.* | todo | unblock | schemas/src/versions.ts DECLARED_LAGS |
| 3 | `kmi-0-3-8` | KMI 0.4.0: activity spelling, §7.1(f) carrier, most-restrictive pairs, OTIO refusals<br>*Now against KMI 0.4.0. See DECLARED_LAGS.kmi.* | todo | unblock | ROADMAP koine-pins row |
| 3 | `kcb-0-5-reader` | Read KCB 0.5 cards as koine writes them<br>*Accepted by the operator 2026-12-25; the last fix, for a card shape the console could not call, was not re-reviewed.* · rounds 6 → 6 → 6 → 7 → 7 | done | unblock | ROADMAP; koine AG-1/AG-2 |
| 3 | `kcb-agentcard-crawl` | Registry crawls the AgentCard extension, not the removed standalone manifest<br>*The registry reads providers off /.well-known/agent-card.json, with no fallback to the file KCB 0.5.0 removed. Ten running services were crawled and indexed by each of four reviewers (7, 7, 9, 9).* · rounds 7 → 7 → 9 → 9 | done | replace | koine AG-1 |
| 3 | `kcb-version-schema-id` | Carry capability version, deprecation and port schema_id in the registry<br>*Includes §7.3d: a returned entry carries `deprecated` and `removal_version`, and a deprecated one ranks lower. Path steps too, in both engines. Also §7.1: recompute a port's `schema_id` (`kcb1` and `kcb2`) and report one that does not match, which is §7.2's silent mutation.* | todo | unblock | koine AG-2 |
| 3 | `kcb-invocation-context` | KCB §4.6 invocation context carriers (a home for accept_tiers?) | todo | feature | koine KCB 0.5.9 |
| 3 | `worlds-to-fabric-legs` | Extend kcs:worlds-to-fabric for arg_types, reproduction and multi-class legs | todo | unblock | ROADMAP |
| 3 | `kcs-structure-matches` | Close DR-10: name the structure_matches predicate<br>*The console's KCS §5 vocabulary is koine's, compared with koine's text by a test. structure_matches reports pending, never a pass, until agora implements what KCS 0.5.0 §5.2 says it compares. media_map_complete is a declared console extension.* · rounds 6 → 8 → 8 → 9 → 9 | done | fix | koine promotability |
| 3 | `kcs-live-run` | KCS live run past 27/48 and a first release (0 tags; @agora/sdk not on npm) | todo | feature | rosetta gauntlet-loops/agora.md |
| 3 | `kcb-invoke-version` | KCB §4.4: version, quoted_cost and planned_leg at invoke, and the major a grant was issued at | todo | unblock | koine KCB 0.5.0, 0.5.7 |
| 3 | `kcb-stream-and-fetch-outcomes` | KCB §4.2d, §4.5, §7.3g: name the adjustment answers, fetch outcomes and lifecycle frames | todo | unblock | koine KCB 0.5.0, 0.5.2, 0.5.5, 0.5.8 |
| 3 | `kcb-0-5-pin` | Move the KCB pin and the version agora emits to 0.5.x, and delete the declared lag<br>*Now against KCB 0.5.10. See DECLARED_LAGS.kcb.* | todo | unblock | schemas/src/versions.ts DECLARED_LAGS; after the other kcb items |
| 3 | `knowledge-deliver-over-mcp` | Deliver a grounding pack to a provider whose knowledge sink is an MCP tool<br>*An entry with no binding is the MCP tool of its own name at params.mcp (KCB §2.4), but the knowledge bridge posts the bare pack to that address. Done when: a sink served over MCP gets the pack through tools/call, or is refused by name, bound or not; a test drives a real MCP handshake; a sink with its own endpoint still gets the plain POST.* | todo | unblock | KCB §2.4; fifth review of kcb-0-5-reader |
| 3 | `console-extension-label` | Show in the console report and UI which assertions are console extensions, not KCS §5<br>*Each assertion in a report names the clause its console extension covers; the page marks it beside the predicate and KCS §5 rows show nothing extra. Archives carry it and report ids are unchanged.* · rounds 8 → 8 → 9 → 9 | done | fix | found while closing DR-10: the docs say extensions are reported as such, and nothing does |
| 3 | `console-browser-build` | The console does not load in a browser: @agora/registry pulls Node modules into its bundle, and no gate builds or opens it<br>*The console opens in a real browser from the dev server and a production build. Pages import /core entry points with no Node in them; make check-pages builds and opens the console and Studio on every run.* · rounds 9 → 9 | done | fix | found while screenshotting console-extension-label; on main since 2026-07-23 (afdf29c) |
| 3 | `console-live-router` | The console page cannot reach a running router: the browser blocks the request, because no router sends Access-Control-Allow-Origin, so the README's live run shows four failures<br>*AGORA_ALLOWED_ORIGINS lists the web origins that may read either router's answers; unset, nothing changes. The console passes 4 of 4 against both routers in a real browser.* · rounds 7 → 8 → 9 → 9 | done | fix | critic round 1 on console-browser-build |
| 3 | `router-origin-refusal` | Any web page can make a reachable router spend: both routers serve a POST whatever its Origin, and a browser sends a text/plain one without asking. MCP requires servers to validate Origin<br>*Neither router spends for a web page that AGORA_ALLOWED_ORIGINS does not list, and the generation routes answer only a POST.* · rounds 4 → 9 → 9 | done | fix | critic round 1 on console-live-router |
| 3 | `service-origin-refusal` | Any web page can post to the other services too: the registry, grant issuer and trainer read a text/plain body from any Origin (confirmed), and knowledge and resolver share that code. A page could add or remove registry entries, mint a grant, or start a training job<br>*The registry, grant issuer, knowledge, resolver and trainer refuse any request from a web page that is not a GET, HEAD or OPTIONS.* · rounds 8 → 8 → 9 → 9 | done | fix | found by agora-main on router-origin-refusal |
| 3 | `example-origin-refusal` | The example participants answer a post from any web page. Today they only run toy string functions, but they are templates to copy, and one is an MCP server, which must validate Origin | todo | fix | critic round 1 on service-origin-refusal |
| 3 | `registry-mapping-address` | The knowledge service cannot start against current koine, and neither can anything else that loads the relation registry through the SDK: the loader fetches predicate-mapping.json from koine, which moved it out as deployment data. The tests pass because they use a saved copy<br>*The knowledge service starts and delivers against current koine. The SDK reads the vocabulary from koine and the mapping from the address a deployment gives it.* · rounds 8 → 8 → 9 → 9 | done | fix | critic round 4 on service-origin-refusal |
| 3 | `version-drift-root` | version-drift.test.ts looks for koine beside schemas/ rather than beside the repo, and finds it only through git | todo | fix | critic round 2 on registry-mapping-address |
| 3 | `grant-world-ids` | The grants service refuses a grant that names a whole world id, which is the only form koine now accepts<br>*KCB 0.5.10 §5. A scope with a colon is refused with 422, and a bare world name, which now authorizes nothing, is minted. Also decide what world/* and * mean, and accept only the one instant form.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `grant-expiry` | The router honours a grant after it has expired<br>*Five rounds without a pass. What works: an ended grant is refused on subscribe and fetch, and a stream ends with its grant, over HTTP/1.1 and HTTP/2. What is left: an HTTP/2 client that stopped reading may get one last event per stream when it reads again (written in the README). To close it, the router would send each event's first line, and hold the rest until that line is out. The 60 second cut-off is its own item, subscribe-idle-cutoff.* · rounds 7 → 7 → 6 → 7 → 6 | review | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `registry-find-unknown` | A registry search ignores terms it does not know and answers with every provider<br>*KCB 0.5.10 §3.2: answer {unsupported: [names]} instead. A card with a cost but no est_units is also refused whole.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `port-matching-0-5-10` | World patterns, port comparison and path costs give wrong answers under KCB 0.5.10<br>*§2.1 and §3.2, in registry/src and its Rust twin: a trailing * in a world pattern, lower dialect tiers, omitted members, and units from different providers added together.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `fetch-outcome-names` | Fetch answers do not name their outcome, and a posture cannot name the unknown class<br>*KCB 0.5.10 §4.5a and §4.3a: the KCB-Fetch-Outcome header, and the string unknown in admits.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `otio-version-refusal` | The Rust timeline reader accepts OTIO versions and clip forms it should refuse<br>*KMI 0.4.0 §4.1 and §4.2, and §3: a perceptual match must name its matcher.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `kcs-tier-misuse` | Six scenario assertions check tier_resolved against a router rung or an egress class, not a trust tier<br>*Wrong since KCS 0.4.0 §9(e). finetune, finetune-multimodal, resume-checkpoint, audio-modalities (two) and provider-router-roundtrip.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `kcs-0-5-runner` | The conformance runner follows KCS 0.5.0: document check, scheduling, evidence binding, report<br>*The first part of closing the KCS lag. On one branch: these rules change what a 0.4.0 document means.* | todo | unblock | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `kcs-0-5-validate` | The validate step, its three predicates, structure_matches, and the KCS 0.5.0 pin<br>*Second part, after kcs-0-5-runner and the KGP row. Moves the pin, the scenarios and the live-run evidence together.* | todo | unblock | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `held-schema-copies` | May a held version also hold its copied schemas, so CI is green while the work is done?<br>*The operator chose to hold the copies (2026-12-25). Each names the exact koine file read, is listed on every run, and fails when koine changes it again.* | done | feature | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `trainer-record-count` | The trainer prices a dataset at zero when its header does not say how many rows it has<br>*KFT 0.9.0 §7 requires refusing it as invalid. A job whose only data is such record files then passes any budget ceiling. resolve.py record_facts.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `trainer-silent-policy` | The trainer treats a missing sharing policy or licence as permission<br>*KFT 0.9.0 §4.2 and §4.3: silence is local-only, and a missing licence is refused. RecordFacts.egress defaults to exportable. Refusing a base model with no stated licence affects every caller, so the message must say what to add.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `trainer-artifact-ids` | Full-weight training runs are labelled adapters, and exports nobody made get ids<br>*KFT 0.9.0 §3, §5.3. Also stops minting agora:model and agora:org ids.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `trainer-run-record` | A training run leaves a durable record even when it fails<br>*KFT 0.9.0 §5.2: opened before work starts, each checkpoint stored before its event, closed at the end whatever happened.* | todo | unblock | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `kft-0-9-pin` | The rest of KFT 0.9.0, its schemas and fixtures, and the pin<br>*Row checks, a paired job's media not counted twice, comparison on arrival, graded admission refusals and the three console scenarios. Moves the finetune-job, header and provenance copies in both languages, with KINP and KGP.* | todo | unblock | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `pack-verify-0-8` | The resolver accepts a grounding pack whose contents no longer match its id<br>*KGP 0.8.1 §2.1. koine's altered pack is ingested. Needs the canonical TSV and pack id.* | todo | fix | reading koine 2dd5c96 for koine-0-6-catchup |
| 3 | `kgp-0-8-pin` | The rest of KGP 0.8.1, and the pin<br>*After kgp-0-7-licence-classes and pack-verify-0-8: the record shape, the tier rule and the dialect a pack declares, the two missing link relations, withdrawals, number and datetime spellings, record nodes and the w3id.org root. Then the pin, with KINP and KFT, whose schemas refer to each other.* | todo | unblock | review of koine-0-6-catchup |
| 3 | `invoke-grant-check` | The router's card says invoke needs a grant, but no call is checked for one | todo | fix | found by agora-main |
| 3 | `subscribe-idle-cutoff` | A subscription that only listens is cut after 60 seconds<br>*A subscription that only listens now stays open over HTTP/1.1 and HTTP/2: a comment every 15 seconds keeps it so. An HTTP/2 stream whose client leaves an event waiting for 60 seconds is ended. While no events come, a client that has stopped reading cannot be told from one that listens, so its stream may stay open.* · rounds 7 → 7 → 9 → 9 | done | fix | review of grant-expiry, round 5 |
| 3 | `ladder-idle-cutoff` | A generation that takes over 60 seconds, such as three slow providers in turn, may lose its answer | todo | fix | found while fixing subscribe-idle-cutoff; not yet reproduced |
| 4 | `hono-http` | Replace the three hand-rolled node:http servers with Hono | todo | replace | rosetta DECISIONS |
| 4 | `zod-validators` | Collapse hand validators that duplicate ajv into zod | todo | replace | rosetta DECISIONS |
| 4 | `otp-json` | Replace apr_json.erl with OTP 27 json | todo | replace | rosetta DECISIONS |
| 4 | `axum-translation-service` | Translation service: raw TcpListener → axum/hyper | todo | replace | rosetta DECISIONS |
| 4 | `one-path-search` | Keep one path search; drop the Rust registry/path-index duplicate | todo | replace | rosetta DECISIONS |
| 4 | `csv-crate` | Swap the hand TSV codecs for the csv crate | todo | replace | rosetta DECISIONS |
| 4 | `front-litellm` | Front LiteLLM at the adapter layer inside the router | todo | replace | rosetta build-vs-adopt; ADR-0004 |
| 5 | `trainer-resume` | Trainer: checkpoint publication and a resume path (KFT §3.4) | todo | feature | engine-gap gap 6 |
| 5 | `trainer-eval` | Trainer: read eval[] after the terminal event | todo | feature | engine-gap gap 7 |
| 5 | `trainer-metering` | Trainer: meter spent_units against the ceiling | todo | feature | engine-gap gap 8 |
| 5 | `trainer-large-scale` | Training image, transformer-scale config, FT-J placement<br>*Waits on gpu-trainer-funding* | blocked | feature | ROADMAP Phase A |
| 5 | `wire-codec-breadth` | Widen the wire codec past 16 pairs (or adopt req_llm) | todo | feature | ROADMAP Ongoing |
| 5 | `reprove-dispatch-guards` | Re-assert resolve_all / unpriced guards on each new rung | todo | fix | ROADMAP wishlist |
| 5 | `trainer-records-fetch` | Trainer: a real fetch path for a job's preference records, so the stock service can run the dpo jobs it advertises | todo | feature | found by agora-main (runner.py reference_ladder defaults to no_records) |
| 6 | `studio-demo-build` | Studio gets a build script, a populated demo page and README screenshots<br>*Accepted by the operator on 2026-12-25 after five rounds (8, 9, 8, 8, 9). make studio-demo serves Studio over a sample fabric; the shipped Studio still starts empty, and the gate opens both in a browser.* · rounds 8 → 9 → 8 → 8 → 9 (target 9) | done | feature | studio/package.json |
| 6 | `studio-wow` | Studio UI gauntlet: navigation, layout, theme, live topology, until the judge is wowed<br>*Five rounds: 2.5 for the original page, 8.5 now from two blind judges, with nothing broken. Short of the 9 asked for. What they still want: the failed calls on a large map are too busy a picture, the connections table cannot be sorted, and the Documents page gives no example when there is nothing to show. Accept it as it is, or ask for another round.* · rounds 7 → 7 → 8 → 8 → 8 (target 9) | review | feature | owner request 2026-12-23 |
| 6 | `console-wow` | Console UI gauntlet: scenarios, explorer and monitor, until the judge is wowed<br>*Done when: the console opens on something that says what was checked and whether it held; a scenario's steps can be read and followed; the page has light and dark themes and works at 1100 px and on a phone; and a judge shown screenshots without being told which is new scores every screen 9 or more, twice.* | in-progress | feature | owner request 2026-12-23 |
| 6 | `message-shared-trace` | Studio counts two calls under one parent trace as one message | todo | fix | review of studio-demo-build |
| 6 | `health-repeat-count` | Studio adds failures from separate outages into one count | todo | fix | found by agora-main |
| 7 | `python-router-retirement` | Retire the Python router once Phase E preconditions 1–3 hold | parked | replace | ROADMAP Phase E |
| 7 | `knowledge-volume` | Declare §4.2 volume on knowledge subscribe ports | parked | feature | versions.ts KCB row |

</details>

*Loops: update `.github/roadmap/roadmap.json` with `node scripts/roadmap-tracker.mjs set|round|loop …`, re-render, and commit the state, the SVGs and this README together. `--check` fails when this section is stale.*
<!-- roadmap:end -->


agora is a collection of small, self-contained services that let separate AI systems find and
call each other over the network without hand-wiring a bridge between every pair. It is for anyone
building services that need to talk to models and to each other — start by running the pieces you
want, self-host the ones you need, or use them as a reference to test your own implementation
against.

The fastest thing it gives you today is a **model gateway that runs for free out of the box**: an
OpenAI-compatible endpoint you can point any existing client at, that answers immediately with no
API key and never surprises you with a bill. Everything else builds outward from there.

## The problem it solves

Connect *N* AI systems to each other pairwise and you end up writing roughly *N²* one-off
integrations — every new system has to learn every other system's private address, format, and
quirks. And connecting to models directly means scattering vendor SDKs, API keys, and
cost-control logic across every service that needs a completion.

agora replaces both with a shared runtime. Services advertise what they can do; callers discover
them by *capability* instead of by hard-coded address; and a single gateway sits in front of every
model backend with one uniform interface and one place to cap spending. Add a new participant and
it learns *one* set of conventions, not one per peer.

## How it works

agora is built on a few deliberate ideas. None of them require prior knowledge to use.

- **Addresses, not proxies.** The discovery registry is a phone book, not a switchboard. You ask
  it "who can do X?" and it returns an *address*; you then connect to that service **directly**.
  Your actual traffic never flows through agora. This keeps the shared layer thin and the
  cleverness at the edges.

- **Everything is described by capability, never by name.** There is no membership list. A
  participant is simply anything that publishes a manifest describing its capabilities and answers
  on the wire. agora never needs to know *who* is calling — only *what* is asked for.

- **A model gateway that always completes.** The gateway (called the **provider-router**) owns a
  fallback chain — paid vendor → local model server → local model → a built-in deterministic
  placeholder. It walks the chain until a rung can serve the request, and the bottom rung can
  never fail. With no keys configured, every request lands on the free placeholder tier, so a
  fresh install works and spends nothing.

- **Spend is capped before anything is contacted.** Each request can carry a budget ceiling. Any
  tier whose projected cost exceeds it is skipped *without being called*, falling through to a
  cheaper — ultimately free — option. Cost control is a property of the system, not something each
  caller reimplements.

- **Proof over promises.** A conformance console runs test scenarios against the *real*
  connections between services and checks that the guarantees held, producing a citable report.

agora provides *reference implementations* of a set of open interchange contracts published in a
separate, public project called [koine](https://github.com/danieldekerlegand/koine). You do not
need koine to use agora — the services here run and are useful on their own. koine is where to
look if you want to understand the contracts in the abstract or implement one yourself; see
[Going deeper](#going-deeper).

## Getting started

In a hurry? **[The quickstart](docs/tutorials/quickstart.md)** goes from installing the client SDK to
running a discoverable peer and making your first call against it, in about five minutes.

Otherwise, clone the repo and install every area's dependencies:

```sh
make install    # uv sync + npm install (the Erlang toolchain is optional; its gate skips cleanly)
make check      # run every area's quality gate; CI runs this with every toolchain present
make help       # list all targets — the authoritative list; `make build` produces the SDK +
                # schemas dists, the console bundle, and the router + trainer wheels
```

The best first success is the zero-spend model gateway. Start it from the checkout, then point
any OpenAI client at it:

```sh
uv run --project provider-router agora-provider-router   # binds AGORA_HOST:AGORA_PORT (default 0.0.0.0:8000)
curl localhost:8000/doctor                               # shows the resolved fallback chain per modality — dials nothing
```

> **Correction (2026-09-03) — nothing here is published yet, so this is a checkout command.**
> This block used to read `pip install agora-provider-router`. That package does not exist:
> `https://pypi.org/pypi/agora-provider-router/json` answers **404**, as does
> `https://registry.npmjs.org/@agora/sdk`, and the repository carries **0 tags**. The
> distribution names are real — they are what `pyproject.toml` and `package.json` declare, and
> what `make build` writes — but no release has been cut. **[The quickstart](docs/tutorials/quickstart.md)
> is the one home for how to install agora today**; every other install instruction in this
> tree points at it.

```python
from openai import OpenAI

client = OpenAI(base_url="http://localhost:8000/v1", api_key="unused")  # key unused on the free tier
resp = client.chat.completions.create(
    model="gpt-4o-mini",                                     # a hint; the router resolves the actual tier
    messages=[{"role": "user", "content": "hello"}],
    extra_headers={"X-Agora-Budget-Units": "0"},             # a spend ceiling of 0 → free tier only
)
print(resp.choices[0].message.content)
```

Enable a paid or local tier with one environment variable per setting:

```sh
run() { uv run --project provider-router agora-provider-router; }
AGORA_PROVIDER_OPENAI_API_KEY=sk-...      run    # enable the paid OpenAI tier
OLLAMA_BASE_URL=http://localhost:11434    run    # enable a local ollama tier
```

## Learn by example

Start here — install the SDK, run a participant, make your first call, every command real:

- **[Quickstart: install to first call](docs/tutorials/quickstart.md)**

The three-step walkthrough takes a project from nothing to fully connected — **run** the gateway,
**discover** a capability through the registry, and **prove** the round-trip with a conformance
scenario — with every command explained:

- **[Wiring a project into agora](docs/guides/walkthrough-wiring-a-project.md)**

To go the other way — become a peer others can find — copy the ~20-line starter, which serves an
AgentCard carrying its KCB manifest and answers on the wire:

- **[The participant starter](examples/participant-starter/README.md)**

For something already running to point a console or Studio at, there is a small **sample** cast of
thin participants — an app and three services, each barely more than a local inference call:

- **[Thin local-inference examples](examples/local-inference/README.md)**

To see Studio before you have anything running, `make studio-demo` builds and serves it over made-up
data:

[![Agora Studio showing sample participants, the messages between them, and which connections are up](examples/studio-demo/studio-demo.jpg)](examples/studio-demo/README.md)

## Components

Each component is an independent service you can run on its own.

| Component | Where | What it is |
|---|---|---|
| **provider-router** | [`provider-router-erl/`](provider-router-erl/README.md) | The OpenAI-compatible model gateway. Owns the always-completes fallback chain (paid → local model server → local model → deterministic placeholder), per modality, with cost estimation and budget-ceiling enforcement. |
| **discovery registry** | [`registry/`](registry/README.md) | The service phone book: `find` a capability, get back an **address**. It ranks routes cheapest-first, can chain capabilities across providers, and **never relays traffic**. |
| **identity resolver** | [`resolver/`](resolver/README.md) | Resolves and reconciles entity identifiers against a deployment's configured authority — the canonical store for who's who. |
| **knowledge sync** | [`knowledge/`](knowledge/README.md) | The KGP data-plane bridge: any producer's claims, checked against the shared relation vocabulary and the license/egress/dialect gates, delivered to a KGP consumer as a content-addressed grounding pack. A conduit with a gate — it stores nothing. |
| **grant issuer** | [`grants/`](grants/README.md) | The KCB §5 capability-grant issuer: mints, signs and publishes the verification material for the `<verb>:<scope>` grants (with their `budget_units` ceiling) that the router and the trainer already enforce. It issues credentials — it stands in nobody's path. |
| **translation engine** | [`translation/`](translation/README.md) | Translates knowledge and media between a canonical graph shape and the formats on either side of a bridge. One core, several front-ends (WebAssembly, native Python binding, HTTP service). |
| **conformance console** | [`console/`](console/README.md) | A scenario runner + UI that drives real connections between services and asserts the guarantees held. An observer, not a hub. |
| **Studio** | [`studio/`](studio/README.md) | The topology/observability UI shell: a live graph of participants and their MCP/A2A connections, per-connection health, a spec viewer, an animated message viewer and analytics dashboards. Ships with **no** cast — you hand it a config. An observer, not a hub. |
| **trainer** | [`trainer/`](trainer/README.md) | The general-purpose model fine-tuning capability: KFT admission, the egress/license gates, placement, spend metering, telemetry, lineage and registration. It imports no training framework: an engine runs out of process behind a configured launcher ([ADR-0001](docs/decisions/adr-0001-trainer-engine-out-of-process.md)), and the reference one trains small `text-generation` × `dpo` jobs once a deployment supplies the fetch path for their preference records. Whatever it cannot run, it refuses in the KFT §8.1 vocabulary rather than pretending to train. Specialized, corpus-specific finetuners run as their own services. |
| **client SDK** | [`clients/sdk/`](clients/sdk/README.md) | `@agora/sdk` — one install for a participant: serve an AgentCard carrying a KCB manifest, find a peer, get an **address** you dial yourself. |
| **schemas** | [`schemas/`](schemas/README.md) | `@agora/schemas` — the shared manifest schemas and protocol types every area (and the SDK) is built on. |

## Layout

Each directory is a **buildable unit with its own quality gate**. agora is intentionally polyglot
(see [Going deeper](#going-deeper) for why) — the language of each service is an internal detail,
since everything is reached over the wire, never imported across a language boundary.

| Area | Language | Gate |
|---|---|---|
| `provider-router-erl/` | Erlang/OTP (rebar3) | `make check-router-erl` — the canonical router; compile + dialyzer + eunit + ct (skips cleanly when Erlang is absent) |
| `provider-router/` | Python (uv) | `make check-provider-router` — ruff + mypy + pytest |
| `trainer/` | Python (uv) | `make check-trainer` — ruff + mypy + pytest |
| `registry/` | TypeScript | `make check-registry` |
| `resolver/` | TypeScript | `make check-resolver` |
| `knowledge/` | TypeScript | `make check-knowledge` — the KGP knowledge-sync bridge |
| `grants/` | TypeScript | `make check-grants` — the KCB §5 capability-grant issuer |
| `console/` | TypeScript + React | `make check-console` |
| `studio/` | TypeScript + React | `make check-studio` — the topology/observability UI shell (ships with no participants) |
| `schemas/` | TypeScript | `make check-schemas` |
| `clients/sdk/` | TypeScript | `make check-clients` — the published client SDK (`make build` emits its `dist/`) |
| `service-http/` | TypeScript | `make check-service-http` — the four services' shared `node:http` plumbing (private; transport only, no protocol) |
| `examples/participant-starter/` | TypeScript | `make check-examples` — the copy-and-run participant starter |
| `examples/local-inference/` | TypeScript | `make check-examples` — the thin sample cast (an app + three services) |
| `examples/studio-demo/` | TypeScript + React | `make check-examples` — Studio over a made-up fabric (`make studio-demo` serves it) |
| `translation/` | Rust (cargo) | `make check-translation` — build + clippy + test |

There are two provider-router areas: the **Erlang app is the canonical one you deploy**, and the
**Python app stays in the tree as the executable specification** the Erlang app is tested against,
byte for byte. A change to the router's external behavior must land in both or in neither. That
outcome — Erlang as the canonical router — is the decision of ADR-0004 (a private deployment ADR:
the deployment-history records ADR-0002–0004 live in the operator's private integration repo, so
there is no public file to link). The engineering reasoning is in [`DESIGN.md`](DESIGN.md).

## Status

Every component above is implemented and gated — `make check` runs each area's quality gate. CI
runs it too, after the roadmap and doc-link checks, with every toolchain and a koine checkout in
place, and fails where a laptop missing one would skip. A few edges are still in progress:

- **Conformance console.** It reads the exchange record koine ratified (KCS 0.4.0 §9) and
  evaluates every predicate in that version's §5 except `structure_matches`, which has no stated
  basis before KCS 0.5.0. That one and the three 0.5.0 adds report pending, which never counts as a
  pass. A call between two other peers is visible only when one of them emits a record of it on a
  stream the console watches.
- **Trainer.** It implements what KFT 0.8.0 asks of a `finetune` provider (0.9.0's additions are held,
  see koine pins below) and has **one
  working engine, for the small end**: `text-generation` × `dpo`, out of process, inside an envelope
  the manifest publishes. The stock service still refuses those jobs
  (`preference-pairs-unavailable`) until a deployment supplies the fetch path for the job's
  preference records. Every other valid job is refused with a graded KFT §8.1 code that names the
  gap, such as `engine-not-configured`, `unsupported-method` or `out-of-scale`. The **large-scale** tier
  still needs a funded GPU deployment.
- **Erlang-router cutover.** The Python router stays in the tree as the executable specification
  until the cutover's preconditions land.
- **koine pins.** All six contracts are held behind koine's latest, each declared in
  [`schemas/src/versions.ts`](schemas/src/versions.ts) with what is missing.

The full picture — what is done, what is in flight, and the phased plan — is
[`ROADMAP.md`](ROADMAP.md).

**Agora Studio** — the topology/observability UI listed in the table above — is **built**: a live
graph of participants and their MCP/A2A connections, a per-connection health panel, a spec viewer,
an animated on-the-wire message viewer and the analytics dashboards, all over the registry and
resolver surfaces. It ships with **no** cast; you hand it a config. See
[`studio/README.md`](studio/README.md).

> **Correction (2026-09-03) — Studio was described here as "planned".** It was Phase G on the
> roadmap when this paragraph was written and shipped across `chief/60`–`66`; the last two views
> it named as future work, the message viewer and the analytics dashboards, are
> `studio/src/MessageViewer.tsx` and `studio/src/Analytics.tsx`. The Layout table twelve lines
> above already listed `studio/` as a gated area, so this file disagreed with itself.

## Going deeper

- **[`DESIGN.md`](DESIGN.md)** — the architecture and the *why*: the always-completes supervision
  tree, why the stack is polyglot, and the design of the registry, resolver, and translation
  surfaces.

- **[`docs/explanation/prior-art.md`](docs/explanation/prior-art.md)** — how each component relates to existing tools
  (LLM gateways like LiteLLM, agent registries, the reconciliation API): what agora deliberately
  reuses versus what it adds.

- **[koine](https://github.com/danieldekerlegand/koine)** — the open specifications agora
  implements, if you want to understand the contracts in the abstract or build your own conformant
  system. koine is *specification only* (no code); agora is the runtime. The core specs:

  | Spec | What it covers |
  |---|---|
  | [Identity & Namespace](https://github.com/danieldekerlegand/koine/blob/main/specs/identity.md) (KINP) | How every entity gets a stable, shared name |
  | [Grounding-Pack](https://github.com/danieldekerlegand/koine/blob/main/specs/grounding-pack.md) (KGP) | How knowledge (facts, graphs) is exchanged |
  | [Capability-Bus](https://github.com/danieldekerlegand/koine/blob/main/specs/capability-bus.md) (KCB) | How a service advertises a capability and another discovers and calls it |
  | [Media-Interchange](https://github.com/danieldekerlegand/koine/blob/main/specs/media-interchange.md) (KMI) | How media (assets, edit lists, metadata) is exchanged |
  | [Conformance-Scenario](https://github.com/danieldekerlegand/koine/blob/main/specs/conformance-scenario.md) (KCS) | The test format for proving an implementation is correct |
  | [Fine-Tuning](https://github.com/danieldekerlegand/koine/blob/main/specs/fine-tuning.md) (KFT) | How a fine-tuning job is described, admitted, refused and reported |

  The design decision that created this repo — a thin shared commons with direct-dial peers and a
  registry that returns addresses — is
  [ADR-0001](https://github.com/danieldekerlegand/koine/blob/main/decisions/ADR-0001-control-plane-topology.md).

## License

Apache-2.0 — see [`LICENSE`](LICENSE). Every buildable unit declares the same license; sharing one
license across the tree is what makes any capability here safe to vendor, self-host, or fork.
