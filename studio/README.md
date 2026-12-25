# `studio` — Agora Studio

The default **topology / observability UI** over a koine-conformant fabric: what is running,
what is connected to what, what crossed those connections, and which contracts each side
advertises. Sibling to `../console`, and the opposite job — the console *proves* conformance by
running authored scenarios, Studio *watches* a fabric that is already running.

Per ADR-0001 decision 7 it is an **observer, not a hub**. It draws what it watched; traffic
between participants never passes through it.

## It ships empty

Studio bundles no apps, no services, no connections and no roster. A fresh install has an empty
stage — an explicit "0 participants · 0 connections", not a spinner — and the cast arrives at
runtime from the user's own configuration: capability, never caller, the same rule the whole tree
obeys (`../CLAUDE.md`). No participant is named in this source, and `backbone.test.ts` fails on
any authored file here that grows a KINP identity literal, an export carrying participant data, or
a verb that could move a payload between two participants.

## The cast comes from your config

Studio reads one self-describing document — the format tag names and versions itself, so an
unrecognized one is refused rather than guessed at — and draws exactly the fabric it describes:

```json
{
  "format": "agora.studio.config/v1",
  "participants": [
    {
      "identity": "<kinp identity>",
      "label": "<what to show>",
      "capabilities": ["<name>"],
      "endpoints": { "a2a": "<url>", "mcp": "<url>" },
      "manifest": { "<the KCB manifest body you read for it>": "…" },
      "card": { "<the AgentCard you read at its own address>": "…" },
      "expected": "watchable | unwatchable"
    }
  ],
  "connections": [
    { "from": "<identity>", "to": "<identity>", "transport": "a2a", "expected": "watchable" }
  ]
}
```

Identity is the only required field on a participant. `endpoints`, `manifest` and `card` make a
described fabric *watchable* rather than merely drawn: `endpoints` is where a **peer**
dials, so a host with a probe can ask the far end and the health panel reports something; `manifest` and `card`
are the participant's own documents, so the spec viewer has its own words to render and its
checker something to rule on. All three are your copies of somebody else's bytes — you read them,
Studio does not, and it validates them where it shows them rather than trusting the file.

`expected` is your own word on whether a peer can be watched from where Studio runs. Mark a peer
that is closed on purpose `unwatchable` and connections to it read *unwatchable by design* and are
never dialed, so `unknown` is left for the ones worth looking into. The same field
on a connection overrides its far end's, and where two connections are drawn as one the first mark
wins. Studio never infers it. A host that hands in its own
`discovery.observed` replaces the config's picture, so it carries these marks itself.

That file **lives with you**, in the project whose fabric it describes; nothing like it ships
here, and Studio never goes and fetches one. The host hands the contents in — the browser entry
reads a `<script type="application/json" id="studio-config">` block the serving page carries, and
library callers pass the text (or the parsed object) to `readStudioConfig` themselves. Whatever
could not be read comes back as `problems` and is shown on the stage; a config that describes
nobody, or no config at all, is the empty state above.

### Somebody else's fabric, to look at first

`make studio-demo`, from the repo root, serves Studio already filled with a made-up fabric
([`examples/studio-demo/`](../examples/studio-demo/)). Nothing in it is running. To watch one that is running:

`examples/local-inference/configs/*.studio.json` describe a small sample fabric — thin
local-inference example peers, `example:` scoped, each file marked in its own `note` — so a first
look at Studio can be a populated one. Start the cast (`node src/topologies.ts whole-cast` in
[`examples/local-inference/`](../examples/local-inference/)), paste the config into the block
above, and the graph, the connection panel and the spec viewer all fill from it.

They are **loaded, never bundled**: they live in `examples/`, nothing under `studio/src` imports
them, and they arrive here as config text like any other. `src/examples.test.tsx` reads them off
disk the way a host would and checks what this build makes of them — and checks the line that
keeps them examples, which is that with no config Studio is still empty.

## Layout

| Module | What it is |
|---|---|
| `src/App.tsx` | the shell: the header, which view the address names (map, connections or documents), the stage they mount into, and the footer |
| `src/config.ts` | ingestion: a user's config in, a backbone — plus their copies of the participants' own documents, and whatever could not be read — out |
| `src/topology.ts` | the graph: a KCB discovery answer (`find`, cost-ranked) and the registry's planned routes projected into drawable nodes + typed edges, with node identity settled by the KINP resolver |
| `src/backbone.ts` | the runtime picture — participants, connections, and the normalizer over whatever the caller handed in (defaults to empty) |
| `src/Stage.tsx` | what the stage shows: the empty first-run state, else the graph (discovery's answer when there is one, else the configured cast projected into the same shape): the headline numbers, the map beside the messages, the connections, and the documents. Shows one view when told which, and all of them otherwise. Holds which participant or message is selected |
| `src/TopologyGraph.tsx` | the map: a card for each participant, a line for each connection coloured by its health, messages moving along the lines, and what is known about the selected participant. The same connections are listed in words for screen readers |
| `src/Problems.tsx` | what went wrong while reading, and what to do about it |
| `src/CallTimeline.tsx` | one call over time: a bar for each step, and the replay the map and the bars share |
| `src/layout.ts` | where the map puts each card, and the path of each line between them |
| `src/connection.ts` | per-connection health: where a *peer* dials each link, the probe seam, and the status one observation implies (`up` / `degraded` / `down` / `unknown` / `unwatchable`) |
| `src/history.ts` | the connection log — the pure fold that turns a sequence of passes into uptime and a bounded list of recent failures |
| `src/useConnections.ts` | `useConnections` — one monitoring pass per graph, folded into that log; the health half of the churn seam |
| `src/Connections.tsx` | the connections table: one row each, with its status, how long it has held it, what crossed it and what the far end said when it broke |
| `src/messages.ts` | emitted exchange telemetry projected onto the topology's already-known connections — a span is drawable only when both its ends identify an edge, and an unknown participant is omitted rather than invented |
| `src/MessageViewer.tsx` | the message list, newest first, which holds still while it is pointed at; the inspector, with the other steps of the same call; and the animator the map plays messages with |
| `src/analytics.ts` | the analytics folds over the same spans — cost, latency (min/max/mean/p50/p95), traffic and capability usage |
| `src/Analytics.tsx` | the headline numbers and the calls to each capability; `spans` is a prop, so no spans means tiles that say so rather than wrong ones |
| `src/specs.ts` | the spec reading: which koine contracts a participant advertises, read off its own AgentCard / KCB manifest and cited to the path in it that says so |
| `src/checks.ts` | the spec ruling: every advertised document handed to `@agora/schemas` (`parseManifest` / `parseManifestBody`, versions per `schemas/src/versions.ts`), verdict plus the checker's own reason back |
| `src/SpecViewer.tsx` | the spec viewer: pick a participant, see the contracts it advertises, the documents it advertised them in verbatim, and what validating each concluded |
| `src/ui.css`, `src/ui.ts` | the colours for light and dark, the panels, and the pieces the console wears too |
| `src/App.css` | every style that is only Studio's |
| `src/ThemeSwitch.tsx` | picks light, dark or the system's choice, and remembers it |
| `src/StatusIcon.tsx` | a shape for each status, so none is told by colour alone |
| `src/format.ts` | how names, times, statuses and durations read |
| `src/Identity.tsx`, `src/Json.tsx`, `src/CopyButton.tsx` | an identity cut in the middle, coloured JSON, and copying it |
| `src/useTopology.ts` | `useTopology` — one pass over the lookup surfaces per snapshot, re-run when the host's query moves or it calls `refresh()`; this is the churn seam |
| `src/index.ts` | the package surface (source-first — nothing is emitted) |
| `src/main.tsx` | the browser entry point (`npm run dev -w @agora/studio`) — reads the page's embedded config, if it has one |

## The graph is discovered, not configured

The config above is what a user *asserts*; the topology graph is what is actually **there**. Its
nodes come from the KCB discovery registry — `find` answers with addresses, ranked cheapest-first
(KCB §3) — and `nodesOf` / `discoverNodes` project that answer into nodes, one per discovered
address, in the order discovery ranked them. Studio never fetches a registry: the host hands the
find surface in (an in-process `CapabilityRegistry`, or a client onto a remote one), the same way
it hands in config text. A registry that knows nobody yields no nodes, and a participant that has
left the index is simply absent from the next answer — there is no remembered cast to go stale.

## The edges are connections, and every distinction is somebody else's answer

An edge is one MCP/A2A connection between two participants, and it is typed by which side of
the discovery index it ends on: **internal** when the registry answered with both ends,
**external** when one end is not in the index — an outside peer somebody here talks to. That is
read off discovery on every pass, not assigned: a peer that joins the index turns its edges
internal on the next answer with nothing here edited, and one that leaves goes the other way.
Edges also come from the registry's **capability-path search** (`path`, KCB §3 composition) —
one edge per handoff, carrying the plane the two ends agreed on and marking the hop where the
route crosses planes. Studio draws that plan; it dials none of it.

Node identity is the **KINP resolver's** ruling, not Studio's: each discovered identity goes to
`resolve`, and a `same_as` closure collapses two addresses of one entity into one node — both
addresses kept, reachable if either is, and every edge re-pointed at whoever the node turned out
to be. Lineage (`based_on`) is never joined; merging a thing with what it was modeled on is the
contamination identity.md §4.3 exists to prevent. With no resolver, or with one that cannot
answer, nothing merges and nothing is lost — degraded, never broken.

`discoverTopology` is the whole graph in one call (find → resolve → plan → draw). Nothing is
remembered between calls, which is what makes churn cheap: run it again and the answer is
whatever is true now.

## Health is the far end's own answer, and uptime is counted

Which connections exist is discovery's answer; whether a far end *answers* is only knowable by dialing.
So `monitorConnections` observes each edge the way a peer on it would — a direct dial of the far
end's own published address, replaying that transport's **opening leg** by reference to the
console's wires (A2A: a GET of the peer's Agent Card, `console/src/kcs/a2a-wire.ts`; MCP: a
JSON-RPC `initialize` at the SDK's pinned protocol version, `mcp-wire.ts`). Nothing is relayed:
a probe's request goes to one address and its answer comes back to the prober, which is a second
direct connection *beside* the one being reported on, never a tap on it (ADR-0001 decisions 3 and
7). The `fetch` is an argument, like every other seam here — Studio opens no transport of its own.

The line is drawn at **answered versus not**: a far end that answered at all is there, however
unhappy the answer, so a refusal or a 5xx (or a JSON-RPC `error` at HTTP 200, which is how MCP
refuses) is `degraded` and only silence is `down`. A connection nobody probed is `unknown` — a
reading, never a default. A monitor that reported silence as health would be worse than no
monitor at all.

Three limits of that reading are stated rather than hidden:

- **It is about the far end.** The probe dials `to`, so the panel says *far end up*. It cannot say
  whether the near end is running.
- **Watching is not invoking.** A provider that publishes neither `mcp` nor `a2a` is watched with a
  GET of another `http(s)` address it does publish (its `manifest` first), and the row names which.
  There, `degraded` may only mean that nothing is served at that exact path. Peers still invoke over
  MCP or A2A only. Nothing but an `http(s)` address is ever dialed, and a capability's own address
  only when its provider publishes no other.
- **An address that disappears is an outage.** A far end that was dialed before and now publishes no
  address reads `down` and keeps its history, because a connection is logged under the name it was
  stated by and not under the address it currently resolves to. Only one that never published an
  address is `unknown`. List the peer in `observed.participants` and its link in `observed.connections`: a peer known only from the index
  leaves the graph with it, and takes its rows along. A host that knows why it could not read a peer
  passes the error as that participant's `problem`, and the row reads `down` with it unless a dial
  says otherwise.

`trackConnections` folds the passes into the two things a moment cannot carry: **uptime**, timed
from the first reading that saw the current status and reset the instant it changes, and the
**most recent failures**, in the far end's own words, newest first, with a repeat collapsing into
one row and a count. `<Connections connections={…} />` draws that as text — status, uptime (or
how long it has been failing), latency, and the errors — with no retry button and no verb of any
kind, because Studio watches these links and is not on them. A link that leaves the graph takes
its history with it; there is no stale row to reap.

```tsx
// The host owns the dial, and the probe only ever dials the far end's published address.
<App discovery={{ discovery: registry }} monitor={{ probe: httpProbe(fetch) }} />
```

Without a `monitor`, no connection on the panel is green: each reports as unwatched, or as whatever
the host itself said of it (`expected`, `problem`). A dial that gets no answer is given up after ten
seconds (`httpProbe(fetch, { timeoutMs })`), so one silent peer delays
the rest by no more than that. Leave longer than the timeout between ticks: a new pass replaces one
still running.

## Drawing it, and keeping it true

`<TopologyGraph topology={…} />` renders a topology and nothing else — a value in, elements out,
with no lookup of its own. Everything on it is text: an advertised capability name is a label and
an address is where a *peer* would dial, so there is no button, no link and no handler anywhere on
the picture (ADR-0001 decisions 3 and 7). Each node says whether it was `discovered` or merely
`observed`, marks a provider that is indexed but published no endpoint `unreachable`, and lists
the identities the resolver folded into it, so a merge reads as a merge rather than a
disappearance. Each edge carries its transport, its internal/external scope, and — when it came
out of the path search — the capability the far end serves, the plane they hand off on, and
whether that hop crosses planes.

`useTopology(query)` is what keeps it live. It holds no cast between passes: it runs
`discoverTopology`, renders the answer, and runs another when the host hands in a new query
object (its own next snapshot) or calls `refresh()` (the same index, moved underneath it). A
participant that left the index is absent from the next answer and therefore off the next render
— removal is not a code path anybody has to remember to run. A pass that *fails* is the one thing
that does not empty the graph: the last good picture stays up with the problem reported beside it,
because a registry Studio could not read is not a fabric that emptied.

```tsx
// The host owns both lookups; Studio opens no transport of its own.
<App backbone={configured} discovery={{ discovery: registry, resolver, routes }} />
```

Handing `<App>` no `discovery` leaves it exactly as it was — the configured cast, or the empty
stage. That is what the standalone bundle does: it has no registry to ask.

## Gate

`make check-studio` — the root eslint config, `tsc -p tsconfig.json` (`--noEmit`), and `vitest
run`. Covered by `make check` through `check-ts`. It also builds the page and opens it in Chrome
(`scripts/check-pages.mjs`), because the tests run in jsdom.

## The two views that read telemetry

The animated on-the-wire message viewer and the analytics dashboards both read the exchange record
koine ratified as KCS 0.4.0 §9, through the console's reader (`console/src/kcs/exchange.ts`).
Studio takes its records, `spans`, as a **prop supplied by its host**, so it demands nothing of a
participant that emits nothing: with no records the panels are empty rather than wrong. Each
mounts into the stage this shell provides, and the example setups above populate them the same way
they populate everything else here — they describe a fabric, and every view reads that description.

> **Correction (2026-09-03) — this section was headed "What lands here next" and described both
> views as future work.** They shipped as `chief/63` and `chief/64` (`tasks/chief/completed/`);
> the files are `src/messages.ts` + `src/MessageViewer.tsx` and `src/analytics.ts` +
> `src/Analytics.tsx`, and all four were also missing from the module table above. (The
> section then said the telemetry shape was un-ratified, which stopped being true on 2026-09-12.)
> `README.md` carried the same stale "planned" reading of Studio as a whole and is corrected in the
> same change.

## What a participant says it is

The graph says who is there and the health panel says whether each far end answers. The spec
viewer says what each participant **claims**: the koine contracts it advertises, and the documents it
advertised them in.

Every claim is read off the participant's own publications and cited to the path that produced
it — `manifest.produces[0].plane` is why KGP is on the list, `manifest.kcb_version` is why KCB
is. Nothing is inferred and nothing is filled in: a contract no document mentions is simply not
listed, and a participant nobody published anything for advertises nothing at all.

Two document sources, kept apart because the provider is authoritative and the index is only a
cache (KCB §3):

- **indexed** — the KCB manifest the discovery answer already carried (`TopologyNode.advertised`).
  It costs no second lookup, so it is there whenever discovery found the participant.
- **served** — the A2A AgentCard the *host* read at the participant's own well-known address,
  handed in as the `cards` prop. Studio dials nobody, here as everywhere else; a host that reads
  no cards simply shows the indexed side.

```tsx
<App discovery={{ discovery: registry }} cards={{ 'your:agent:one': cardYouFetched }} />
```

The version a participant declares and the version this build pins sit side by side rather than
being reconciled — a peer on a spec this build does not speak is an ordinary state of a real
fabric, and it is the reader's to judge. A participant that
advertises a contract without stating a version (KMI, usually, by the plane it types its ports with)
shows a blank beside this build's pin.

### …and whether it holds up

Next to every claim is what `@agora/schemas` made of it. Studio validates nothing itself: a
served AgentCard goes through `parseManifest` (card, its single KCB extension, and the manifest
riding in that extension's `params`), a manifest body through `parseManifestBody` — the same
narrowing the KCB registry runs at index time, against the versions pinned once in
`schemas/src/versions.ts`. Whatever it throws becomes the reason, unedited, printed directly
above the bytes it was reached from.

Three verdicts, and the third is the load-bearing one:

- **valid** — the checker read the document and had no complaint.
- **invalid** — it had one, and the row carries it verbatim: `manifest.kcb_version 9.9.9 is not
  readable by KCB 0.2.0`, `manifest.endpoints must be an object, got nothing`.
- **unjudged** — no rule existed to apply. KCB is the contract the schemas package states a
  compatibility rule for (`isCompatibleKcbVersion`); for every other one a declared version that
  differs from this build's pin is a disagreement worth seeing, not a failure Studio has any
  standing to declare. A contract nothing stamped a version on is unjudged for the plainest
  reason there is.

`unjudged` is never styled or reported as a soft pass. A viewer that greened it would be granting
conformance nobody granted — and fabricated conformance is worth strictly less than no viewer.
