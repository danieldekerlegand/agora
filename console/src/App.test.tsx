import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRegistry } from '@agora/registry';
import type { ScenarioDocument } from '@agora/schemas';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from './App.tsx';
import { runConformance, type ConformanceRun, type Discovery } from './commons.ts';
import { CAPTURED_FROM, replaySession } from './fixtures/session.ts';
import { bundledFixtures, monitorStandins, SAMPLE_PROVIDER } from './fixtures/standins.ts';
import { FabricMonitor } from './monitor/monitor.ts';
import { SCENARIO_LIBRARY } from './scenarios/library.ts';
import { PROVIDER_ROUTER_ROUNDTRIP } from './scenarios/provider-router-roundtrip.ts';
import { SAMPLE_PIPELINE } from './scenarios/sample-pipeline.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

/** The live wiring, with the captured session in place of a socket. */
const replay = (scenario: ScenarioDocument): Promise<ConformanceRun> =>
  runConformance(scenario, {
    fetch: replaySession(),
    fixtures: bundledFixtures(),
    routerBaseUrl: CAPTURED_FROM,
    now: () => '2026-07-22T00:00:00.000Z',
  });

/** The library button that runs one scenario — what "on demand" means in the UI. */
function runButtonFor(id: string): HTMLElement {
  const entry = screen.getByText(id).closest('li');
  if (entry === null) throw new Error(`no library entry for ${id}`);
  return within(entry).getByRole('button');
}

/**
 * The report, as a scope. Every scenario's title is on screen twice once the library is
 * listed — once as a menu item, once over the report — so an assertion about *what ran*
 * has to say which one it means.
 */
function reportSection(): HTMLElement {
  return screen.getByRole('region', { name: 'conformance report' });
}

describe('console shell', () => {
  it('mounts and names itself', async () => {
    render(<App run={replay} />);
    expect(screen.getByRole('heading', { name: /conformance console/i })).toBeTruthy();
    await screen.findByTestId('verdict');
  });

  it('surfaces the identities it discovered from the other areas', async () => {
    render(<App run={replay} />);
    expect(screen.getByText('agora:agent:registry')).toBeTruthy();
    expect(screen.getByText('agora:agent:resolver')).toBeTruthy();
    await screen.findByTestId('verdict');
  });
});

describe('the scenario library', () => {
  it('lists every scenario the console ships, with what each one proves', async () => {
    render(<App run={replay} />);
    const library = screen.getByRole('navigation', { name: 'scenario library' });
    for (const entry of SCENARIO_LIBRARY) {
      expect(within(library).getByText(entry.scenario.id)).toBeTruthy();
      expect(within(library).getByText(entry.summary, { exact: false })).toBeTruthy();
    }
    await screen.findByTestId('verdict');
  });

  it('runs a different scenario on demand and reports on that one', async () => {
    // The acceptance criterion in one test: pick a scenario out of the library, it runs
    // over the same plumbing, and its report replaces the last one.
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    fireEvent.click(runButtonFor(SAMPLE_PIPELINE.id));

    const scenario = await screen.findByTestId('report-scenario');
    expect(scenario.textContent).toContain(SAMPLE_PIPELINE.id);
    // Three projects, none of them on the bus — the report has to say so out loud.
    expect(scenario.textContent).toContain('stood in for');
    const report = reportSection();
    expect(within(report).getByRole('heading', { level: 2 }).textContent).toContain(
      SAMPLE_PIPELINE.title,
    );
    expect(within(report).getByTestId('verdict').textContent).toBe('green');
  });

  it('marks the console’s own predicates, and only those', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    fireEvent.click(runButtonFor('kcs:multi-authority'));
    await waitFor(() => {
      expect(screen.getByTestId('report-scenario').textContent).toContain('kcs:multi-authority');
    });
    const row = (predicate: string): HTMLElement => {
      const list = screen.getByRole('list', { name: 'assertions' });
      const item = within(list).getAllByText(predicate, { selector: 'code' })[0]?.closest('li');
      if (item === null || item === undefined) throw new Error(`no row for ${predicate}`);
      return item;
    };
    expect(within(row('claims_converge')).queryByRole('button')).toBeNull();

    const extension = row('replicated_bytes_verified');
    const mark = within(extension).getByRole('button', {
      name: 'console extension: replicated_bytes_verified',
      expanded: false,
    });
    expect(extension.textContent).not.toContain('Not KCS §5');
    fireEvent.click(mark);
    expect(mark.getAttribute('aria-expanded')).toBe('true');
    expect(extension.textContent).toContain('Not KCS §5. KMI §7.1(c)');
    fireEvent.click(mark);
    expect(extension.textContent).not.toContain('Not KCS §5');
  });

  it('re-runs the selected scenario when asked again', async () => {
    render(<App run={replay} />);
    const first = (await screen.findByTestId('report-id')).textContent;
    fireEvent.click(runButtonFor(PROVIDER_ROUTER_ROUNDTRIP.id));
    // Same scenario, same fabric: a second run is the same evidence and so the same
    // address (KCS §4.4). That it re-ran at all is what the button is for.
    expect((await screen.findByTestId('report-id')).textContent).toBe(first);
  });
});

/**
 * Discovery with nothing registered, so the explorer offers only the peers that have not
 * adopted the bus (delta N) — which is what makes the manual test below a test against a
 * stand-in rather than against the one provider that happens to be on the network.
 */
const noRegistrations = (): Promise<Discovery> =>
  Promise.resolve({ registry: createRegistry(), providers: [], problems: [] });

/** Open the explorer on the stand-in composer and return its only capability's form. */
function chooseSampleProvider(): void {
  fireEvent.change(screen.getByRole('combobox', { name: /provider/ }), {
    target: { value: 'consumer:agent:composer' },
  });
}

describe('the capability explorer (manual mode)', () => {
  it('dials nobody until a request is composed and sent', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    await screen.findByRole('combobox', { name: /provider/ });
    expect(screen.queryByTestId('verdict')).toBeNull();
  });

  it('browses the plane-typed ports a provider advertises, priced and addressed', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    await screen.findByRole('combobox', { name: /provider/ });
    chooseSampleProvider();
    // Everything the composer shows comes off the manifest, including what the provider
    // will demand of a caller before it grants anything (KCB §2 `auth`).
    expect(screen.getByTestId('grants-required').textContent).toBe('none stated');
    expect(screen.getByTestId('capability-endpoint').textContent).toBe('no address published');
    // The manifest's own numbers, not the console's opinion of them (KCB §2.1 delta K).
    expect(screen.getByTestId('capability-cost').textContent).toContain('24 budget units');
    expect(screen.getByTestId('capability-cost').textContent).toContain('tier paid-model');
    // A field per input port, labelled with the port's declared type — no hand-written form.
    expect(
      screen.getByRole('textbox', { name: /input 1 · knowledge · shape mood-descriptor/ }),
    ).toBeTruthy();
  });

  it('sends one manual invoke against a stand-in provider and reports it like any run', async () => {
    // The acceptance criterion end to end: no scenario file, the same discovery → direct
    // link → observation log → report plumbing, and the exchange on screen.
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    await screen.findByRole('combobox', { name: /provider/ });
    chooseSampleProvider();
    fireEvent.change(screen.getByRole('textbox', { name: /input 1 · knowledge/ }), {
      target: { value: '{"mood":"elegiac"}' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'ceiling · budget units' }), {
      target: { value: '40' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'send' }));

    expect((await screen.findByTestId('report-scenario')).textContent).toContain('kcs:manual');
    const report = reportSection();
    // Routing, cost and grant come back through the same views a scenario's do.
    expect((await screen.findByTestId('tier-manual')).textContent).toBe('paid-model');
    expect(screen.getByTestId('cost-manual').textContent).toBe('24 budget_units');
    expect(screen.getByTestId('manual-grant').textContent).toContain('granted');
    expect(screen.getByTestId('manual-request').textContent).toContain('"capability": "compose"');
    expect(screen.getByTestId('manual-response').textContent).toContain(
      'consumer:asset:blake3-5c0e33',
    );
    // Stood in for, and the report says so — a manual green is not a claim about a live peer.
    expect(within(report).getByTestId('report-scenario').textContent).toContain('stood in for');
    expect(within(report).getAllByText(SAMPLE_PROVIDER, { exact: false })).not.toHaveLength(
      0,
    );
    expect(within(report).getAllByTestId(/^observation-/).length).toBeGreaterThan(1);
  });

  it('refuses to send a port payload that is not JSON, before anybody is dialed', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    await screen.findByRole('combobox', { name: /provider/ });
    chooseSampleProvider();
    fireEvent.change(screen.getByRole('textbox', { name: /input 1 · knowledge/ }), {
      target: { value: '{oops' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(screen.getByRole('alert').textContent).toMatch(/is not JSON/);
    expect(screen.queryByTestId('verdict')).toBeNull();
  });
});

/**
 * The monitor over the peers it is pointed at, with nothing registered — so every event on
 * screen is one another platform published, and none of it was caused by this console.
 */
const watchStandins = (): Promise<FabricMonitor> =>
  Promise.resolve(
    new FabricMonitor({
      registry: createRegistry(),
      fetch: replaySession(),
      standins: monitorStandins(),
      now: () => '2026-07-22T11:05:00.000Z',
    }),
  );

/**
 * The fabric feed, once the sweep that fills it has landed. Opening the monitor renders the
 * table as soon as the monitor exists — `App` sets it before `sweep()` resolves — so awaiting
 * the TABLE and then asserting on its CONTENTS is a race, and one that only loses when the host
 * is busy: it turned `make check` red twice in four runs while the same suite passed six times
 * out of six on its own. Wait for the sweep's own evidence instead, which is the count.
 */
async function sweptFeed(): Promise<HTMLElement> {
  await waitFor(() => {
    expect(screen.getByTestId('feed-count').textContent).toMatch(/^[1-9]\d* of /);
  });
  return screen.getByRole('table', { name: 'fabric events' });
}

describe('the live fabric monitor (passive mode)', () => {
  it('shows events crossing the fabric that the console did not initiate', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    const feed = await sweptFeed();
    // A KGP delta and a media event, from two platforms, neither of them asked for here.
    expect(within(feed).getAllByText('claim').length).toBeGreaterThan(0);
    expect(within(feed).getAllByText('asset').length).toBeGreaterThan(0);
    expect(within(feed).getAllByText(/producer:world:sample:ent:item-alpha/).length,
    ).toBeGreaterThan(0);
    // Nothing was run, so there is no report — a watch produces observations, not verdicts.
    expect(screen.queryByTestId('verdict')).toBeNull();
  });

  it('renders every emitted control-plane field and leaves a silent provider absent', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    const feed = await sweptFeed();
    expect(within(feed).getAllByText('processor:agent:ingest').length).toBeGreaterThan(0);
    expect(within(feed).getAllByText('consumer:agent:composer').length).toBeGreaterThan(0);
    expect(within(feed).getAllByText('invoke').length).toBeGreaterThan(0);
    // KCS §9(e): `tier` is the provenance trust tier and no other axis — this emitter used
    // to put a ladder rung (`local-model`) in it, which is a non-conformant record. And the
    // spend is printed in the unit the emitter stated (§9c), never in the observer's own.
    expect(within(feed).getByText('acquired')).toBeTruthy();
    expect(within(feed).getByText('18 consumer:credit')).toBeTruthy();
    expect(within(feed).getByText('ok')).toBeTruthy();
    expect(within(feed).getByText(/consumer:agent:composer → processor:agent:ingest/)).toBeTruthy();
    expect(screen.getByTestId('source-producer:agent:publisher').textContent).toContain(
      'emits no exchange telemetry',
    );
  });

  it('says out loud how much of the control plane it can see', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    await sweptFeed();
    const limitation = await screen.findByTestId('monitor-limitation');
    expect(limitation.textContent).toMatch(/absent at the invoke level/);
    // Which peers emit no record of their exchanges is on screen per source, not just in prose.
    expect(
      screen.getByTestId('source-producer:agent:publisher').textContent,
    ).toContain('no exchange telemetry');
    expect(screen.getByTestId('source-processor:agent:ingest').textContent).toContain(
      'emits exchange telemetry',
    );
  });

  it('filters the feed by plane, world and participant', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    await sweptFeed();
    expect(screen.getByTestId('feed-count').textContent).toMatch(/^4 of 4 events$/);

    fireEvent.change(screen.getByRole('combobox', { name: /plane/ }), {
      target: { value: 'media' },
    });
    expect(screen.getByTestId('feed-count').textContent).toBe('1 of 4 events');

    fireEvent.change(screen.getByRole('combobox', { name: /plane/ }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: /participant/ }), {
      target: { value: 'producer:agent:publisher' },
    });
    expect(screen.getByTestId('feed-count').textContent).toBe('1 of 4 events');

    // A time the whole sweep predates: the feed narrows to nothing rather than ignoring it.
    fireEvent.change(screen.getByRole('combobox', { name: /participant/ }), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'since' }), {
      target: { value: '2026-07-23T00:00:00.000Z' },
    });
    expect(screen.getByTestId('feed-count').textContent).toBe('0 of 4 events');
  });

  it('accumulates across sweeps rather than replacing what is on screen', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    await sweptFeed();
    fireEvent.click(screen.getByRole('button', { name: 'sweep again' }));
    await waitFor(() => {
      expect(screen.getByTestId('feed-count').textContent).toBe('8 of 8 events');
    });
  });
});

describe('the shipped scenario, rendered', () => {
  it('runs it on mount and reports green', async () => {
    render(<App run={replay} />);
    expect((await screen.findByTestId('verdict')).textContent).toBe('green');
    expect(
      within(reportSection()).getByText(PROVIDER_ROUTER_ROUNDTRIP.title, { exact: false }),
    ).toBeTruthy();
  });

  it('shows the content address the report was archived under', async () => {
    render(<App run={replay} />);
    expect((await screen.findByTestId('report-id')).textContent).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('shows which tier served the completion and what it cost', async () => {
    // The acceptance criterion in one assertion: a round-trip resolved via the zero-spend
    // tier, with the resolved tier and the cost surfaced in the console.
    render(<App run={replay} />);
    expect((await screen.findByTestId('tier-completion')).textContent).toBe('placeholder');
    expect((await screen.findByTestId('cost-completion')).textContent).toBe('0 budget_units');
  });

  it('shows every assertion with its verdict and the log slice under it', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    for (const predicate of ['tier_resolved', 'cost_within_ceiling', 'always_completes']) {
      expect(screen.getByText(predicate)).toBeTruthy();
    }
    expect(screen.queryByText('fail')).toBeNull();
    // A verdict nobody can audit is an opinion: each one names the entries that convinced it.
    expect(screen.getByTestId('support-served-by-the-zero-spend-tier').textContent).toMatch(
      /supported by #\d+/,
    );
  });

  it('renders the observation timeline, stamped and with the ids each entry touched', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    const timeline = screen.getByRole('table', { name: 'observation timeline' });
    const first = within(timeline).getByTestId('observation-1');
    expect(first.textContent).toContain('2026-07-22T00:00:00.000Z');
    expect(first.textContent).toContain('discovery');
    expect(within(timeline).getAllByTestId(/^observation-/).length).toBeGreaterThan(1);
  });

  it('names the address it dialed directly', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    expect(screen.getByText(/dialed directly over the openai wire/)).toBeTruthy();
  });

  it('renders a red report — with the reason — when the provider is not there', async () => {
    const missing = (scenario: ScenarioDocument): Promise<ConformanceRun> =>
      runConformance(scenario, {
        fetch: () =>
          Promise.resolve({
            ok: false,
            status: 502,
            headers: { get: () => null },
            json: () => Promise.resolve({}),
          }),
        routerBaseUrl: CAPTURED_FROM,
      });
    render(<App run={missing} />);
    expect((await screen.findByTestId('verdict')).textContent).toBe('red');
    expect(screen.getAllByRole('alert')[0]?.textContent).toMatch(/provider-router at/);
  });
});
