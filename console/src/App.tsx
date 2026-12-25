/**
 * The conformance console.
 *
 * Three panels over one engine. The **scenario library** runs an authored KCS document on
 * demand; the **capability explorer** composes a single request by hand from what the
 * registry advertises. Both compile to a `ScenarioDocument` and go through the same
 * `runConformance` — discovery through the registry, a direct link to the provider, one
 * observation log, one report. A manual request that had its own client would be a second,
 * unwitnessed implementation of ADR-0001 decision 7.
 *
 * The **fabric monitor** is the one panel that drives nothing. It subscribes to what
 * providers publish and shows what crossed the fabric whoever caused it — the passive half of
 * the same decision, and the only half that can show an exchange this console was not part of.
 *
 * What a report renders is the same either way: the content address, which providers were
 * discovered, which tier served each routed call and what it cost, every assertion's verdict
 * with the log slice supporting it, and the observation timeline underneath.
 *
 * `run`, `discover` and `observe` are props so a test can replay a captured session instead of
 * opening a socket — the seam is the transport, never the logic under test.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { describeRegistry } from '@agora/registry/core';
import { describeResolver } from '@agora/resolver/core';
import { SPEC_VERSIONS, type ScenarioDocument } from '@agora/schemas';
import { counted, ThemeSwitch } from '@agora/studio/ui';

import '@agora/studio/ui.css';
import './App.css';
import {
  discoverCommons,
  observeCommons,
  runConformance,
  type ConformanceRun,
  type Discovery,
} from './commons.ts';
import { bundledFixtures, bundledStandins, monitorStandins } from './fixtures/standins.ts';
import { Explorer } from './manual/Explorer.tsx';
import { catalogue, type CataloguedProvider } from './manual/catalogue.ts';
import { Answer } from './manual/Answer.tsx';
import { manualScenario, type ManualRequest } from './manual/request.ts';
import { Monitor } from './monitor/Monitor.tsx';
import type { FabricEvent } from './monitor/feed.ts';
import type { FabricMonitor, MonitorSource } from './monitor/monitor.ts';
import { Library, type RunState } from './report/Library.tsx';
import { Head, Report } from './report/Report.tsx';
import { Mark } from './report/Mark.tsx';
import { SCENARIO_LIBRARY, type LibraryEntry } from './scenarios/library.ts';

/**
 * Which panel is open. The library proves properties, the explorer asks questions, and the
 * monitor asks nothing at all — it watches.
 */
export type Mode = 'library' | 'manual' | 'monitor';

/** What each panel's button says. */
const PANELS: Record<Mode, string> = {
  library: 'Scenario library',
  manual: 'Capability explorer',
  monitor: 'Fabric monitor',
};

export interface AppProps {
  /** What the console offers. Defaults to every scenario it ships. */
  library?: readonly LibraryEntry[];
  /** Which one is selected on mount. Defaults to the first in the library. */
  scenario?: ScenarioDocument;
  /** How to run it. Defaults to the live commons — discover, then dial directly. */
  run?: (scenario: ScenarioDocument) => Promise<ConformanceRun>;
  /** How the explorer finds what to offer. Defaults to the same crawl a run does. */
  discover?: () => Promise<Discovery>;
  /** How the monitor opens its watch. Defaults to the same crawl, handed to a monitor. */
  observe?: () => Promise<FabricMonitor>;
  /** Which panel is open on mount. Defaults to the library. */
  mode?: Mode;
}

/** What the monitor panel renders — a read of the monitor's log, never a second copy of it. */
interface Watch {
  sources: MonitorSource[];
  events: FabricEvent[];
  problems: string[];
}

const EMPTY_WATCH: Watch = { sources: [], events: [], problems: [] };

function snapshot(monitor: FabricMonitor): Watch {
  return { sources: monitor.sources(), events: monitor.events(), problems: monitor.unwatched() };
}

/** The one request the explorer has out, or its answer. */
type Sent = RunState & { request: ManualRequest; scenario: ScenarioDocument };

const said = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * The live wiring. The stand-in fixtures a library scenario names (KCS delta N) are the
 * ones this console ships, so the library runs the same way in a browser as in the gate —
 * a stand-in is only ever consulted for a participant the registry could not resolve.
 */
const liveRun = (document: ScenarioDocument): Promise<ConformanceRun> =>
  runConformance(document, { fixtures: bundledFixtures() });

const liveDiscovery = (): Promise<Discovery> => discoverCommons();

/** The watch list the shipped console opens: the crawl, plus the streams it is pointed at. */
const liveObservation = (): Promise<FabricMonitor> =>
  observeCommons({ standins: monitorStandins() });

export function App({
  library = SCENARIO_LIBRARY,
  scenario,
  run = liveRun,
  discover = liveDiscovery,
  observe = liveObservation,
  mode: initialMode = 'library',
}: AppProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const offered =
    scenario === undefined || library.some((entry) => entry.scenario.id === scenario.id)
      ? library
      : [{ scenario, summary: scenario.title }, ...library];
  const [selected, setSelected] = useState(scenario?.id ?? library[0]?.scenario.id);
  const entry = offered.find((each) => each.scenario.id === selected);
  // Kept for each scenario, so that moving through the library does not run it all again, and
  // so that running all of it leaves something to read.
  const [runs, setRuns] = useState<Readonly<Record<string, RunState>>>({});
  const [sent, setSent] = useState<Sent>();
  const [providers, setProviders] = useState<readonly CataloguedProvider[]>([]);
  const [problems, setProblems] = useState<readonly string[]>([]);
  // The monitor instance is kept, not its snapshot: it owns the observation log, so sweeping
  // again appends to what is already on screen instead of replacing the feed with the last
  // few seconds of it.
  const [monitor, setMonitor] = useState<FabricMonitor>();
  const [watch, setWatch] = useState<Watch>(EMPTY_WATCH);
  const [sweeping, setSweeping] = useState(false);

  const answer = useRef<HTMLElement>(null);
  useEffect(() => {
    // The button is under the form, which can be a screen away from where the answer starts.
    if (sent?.phase === 'done') answer.current?.scrollIntoView?.({ block: 'start' });
  }, [sent]);

  const underWay = useRef(new Set<string>());

  const start = useCallback(
    async (document: ScenarioDocument): Promise<void> => {
      if (underWay.current.has(document.id)) return;
      underWay.current.add(document.id);
      const keep = (state: RunState): void =>
        setRuns((current) => ({ ...current, [document.id]: state }));
      keep({ phase: 'running' });
      try {
        keep({ phase: 'done', run: await run(document) });
      } catch (error) {
        keep({ phase: 'error', error: said(error) });
      } finally {
        underWay.current.delete(document.id);
      }
    },
    [run],
  );

  useEffect(() => {
    // Only the library auto-runs, and only what is being looked at. Opening the explorer must
    // not dial anybody: manual mode exists so that what goes out is what an operator composed.
    if (mode !== 'library' || entry === undefined || runs[entry.scenario.id] !== undefined) return;
    void start(entry.scenario);
  }, [entry, runs, mode, start]);

  const [inTurn, setInTurn] = useState(false);
  const startAll = async (): Promise<void> => {
    setInTurn(true);
    // One after another: a scenario's timings should be about it, not about its neighbours.
    for (const each of offered) await start(each.scenario);
    setInTurn(false);
  };

  useEffect(() => {
    // The catalogue is discovery, not traffic: the explorer needs the index before an
    // operator can pick anything, and crawling manifests is what the registry is for.
    if (mode !== 'manual') return;
    let live = true;
    void discover().then((discovery) => {
      if (!live) return;
      setProviders(catalogue({ registry: discovery.registry, standins: bundledStandins() }));
      setProblems(discovery.problems);
    });
    return () => {
      live = false;
    };
  }, [discover, mode]);

  useEffect(() => {
    // Opening the monitor opens a subscription, which is not the same as sending anything:
    // registering as a consumer is the one act ADR-0001 leaves a passive observer (decision 7).
    if (mode !== 'monitor' || monitor !== undefined) return;
    let live = true;
    void observe().then(async (opened) => {
      if (!live) return;
      setMonitor(opened);
      setSweeping(true);
      await opened.sweep();
      if (live) setWatch(snapshot(opened));
      setSweeping(false);
    });
    return () => {
      live = false;
    };
  }, [observe, mode, monitor]);

  const sweep = useCallback((): void => {
    if (monitor === undefined) return;
    setSweeping(true);
    void monitor.sweep().then(() => {
      setWatch(snapshot(monitor));
      setSweeping(false);
    });
  }, [monitor]);

  const send = useCallback(
    (request: ManualRequest): void => {
      const composed = manualScenario(request);
      const keep = (state: RunState): void => setSent({ ...state, request, scenario: composed });
      keep({ phase: 'running' });
      run(composed)
        .then((result) => keep({ phase: 'done', run: result }))
        .catch((error: unknown) => keep({ phase: 'error', error: said(error) }));
    },
    [run],
  );

  return (
    <div className="studio console">
      <header className="studio-header">
        <svg className="studio-mark console-mark" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 11.5V6l-8-3.5L4 6v5.5c0 5 3.4 8.3 8 10 2.3-.8 4.3-2.1 5.7-3.900M8.5 11.5l3 3 9-9" />
        </svg>
        <h1>Conformance console</h1>
        <nav aria-label="console mode">
          {(Object.keys(PANELS) as Mode[]).map((panel) => (
            <button
              key={panel}
              type="button"
              aria-pressed={mode === panel}
              onClick={() => setMode(panel)}
            >
              {PANELS[panel]}
            </button>
          ))}
        </nav>
        <ThemeSwitch />
      </header>

      {mode === 'library' && (
        <div className="with-library">
          <Library
            library={offered}
            selected={selected}
            runs={runs}
            busy={inTurn}
            onSelect={(id) => {
              setSelected(id);
              window.scrollTo?.({ top: 0 });
            }}
            onRunAll={() => void startAll()}
          />
          <main className="page">
            {entry === undefined ? (
              <p role="alert">the scenario library is empty</p>
            ) : (
              <Result
                key={entry.scenario.id}
                entry={entry}
                state={runs[entry.scenario.id]}
                onAgain={() => void start(entry.scenario)}
              />
            )}
          </main>
        </div>
      )}
      {mode === 'manual' && (
        <main className="page explorer">
          <Explorer
            providers={providers}
            problems={problems}
            busy={sent?.phase === 'running'}
            onSend={send}
          />
          <section aria-label="answer" className="answer" ref={answer}>
            {sent === undefined && (
              <div className="studio-panel blank">
                <h2>Nothing has been sent yet</h2>
                <p>
                  Pick a capability, fill in what it takes and send it. The answer shows here word
                  for word, with what it cost and what the console recorded.
                </p>
              </div>
            )}
            {sent?.phase === 'running' && (
              <p role="status" className="studio-panel blank">
                <Mark of="running" /> Waiting for an answer…
              </p>
            )}
            {sent?.phase === 'error' && (
              <p role="alert" className="trouble">
                The request could not be sent: {sent.error}
              </p>
            )}
            {sent?.phase === 'done' && <Answer run={sent.run} request={sent.request} />}
          </section>
        </main>
      )}
      {mode === 'monitor' && (
        // It produces no report by construction: nothing was asked of the fabric, so there is
        // nothing to conform to, only what was observed.
        <main className="page">
          <Monitor
            sources={watch.sources}
            events={watch.events}
            problems={watch.problems}
            busy={sweeping}
            onRefresh={sweep}
          />
        </main>
      )}

      <footer className="studio-footer">
        <p>It watches and asks over its own connections. Nothing passes through it.</p>
        <ul aria-label="built against">
          {(['kcs', 'kcb', 'kinp'] as const).map((spec) => (
            <li key={spec}>
              <span className="spec">{spec}</span> {SPEC_VERSIONS[spec]}
            </li>
          ))}
          <li>
            registry <code>{describeRegistry().identity}</code>
          </li>
          <li>
            resolver <code>{describeResolver().identity}</code>
          </li>
        </ul>
      </footer>
    </div>
  );
}

/** The selected scenario: its report, or how it is getting on. */
function Result({
  entry,
  state,
  onAgain,
}: {
  entry: LibraryEntry;
  state: RunState | undefined;
  onAgain: () => void;
}) {
  const { scenario, summary, source } = entry;
  if (state?.phase === 'done') {
    return (
      <Report
        key={state.run.archive.report_id}
        run={state.run}
        scenario={scenario}
        summary={summary}
        source={source}
        onAgain={onAgain}
      />
    );
  }
  return (
    <section className="report" aria-label="scenario">
      <Head
        title={scenario.title}
        verdict={null}
        summary={summary}
        action={
          state?.phase === 'error' && (
            <button type="button" className="studio-button" onClick={onAgain}>
              Run again
            </button>
          )
        }
      >
        <span>{scenario.id}</span>
      </Head>
      {state?.phase === 'error' ? (
        <p role="alert" className="trouble">
          The scenario could not be run: {state.error}
        </p>
      ) : (
        <p role="status" className="studio-panel blank">
          <Mark of="running" /> Running {counted(scenario.steps.length, 'step')} with{' '}
          {counted(scenario.participants.length, 'participant')}…
        </p>
      )}
    </section>
  );
}
