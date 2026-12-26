import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRegistry } from '@agora/registry';
import type { ScenarioDocument } from '@agora/schemas';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App.tsx';
import { runConformance, type ConformanceRun, type Discovery } from './commons.ts';
import { CAPTURED_FROM, replaySession } from './fixtures/session.ts';
import { bundledFixtures, monitorStandins } from './fixtures/standins.ts';
import { FabricMonitor, type MonitorSource } from './monitor/monitor.ts';
import { Monitor } from './monitor/Monitor.tsx';
import { SCENARIO_LIBRARY } from './scenarios/library.ts';
import { PROVIDER_ROUTER_ROUNDTRIP } from './scenarios/provider-router-roundtrip.ts';
import { SAMPLE_PIPELINE } from './scenarios/sample-pipeline.ts';

afterEach(cleanup);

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

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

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
  it('lists every scenario the console ships, and says which have been run', async () => {
    render(<App run={replay} />);
    const library = screen.getByRole('navigation', { name: 'scenario library' });
    for (const entry of SCENARIO_LIBRARY) {
      expect(within(library).getByText(entry.scenario.id)).toBeTruthy();
      expect(within(library).getByText(entry.scenario.title)).toBeTruthy();
    }
    await screen.findByTestId('verdict');
    expect(within(library).getByRole('status').textContent).toBe('1 passed, 14 not run yet');
    // What the selected one proves is said over its report.
    expect(reportSection().textContent).toContain(SCENARIO_LIBRARY[0]?.summary);
  });

  it('runs all of it on request, and keeps each result to go back to', async () => {
    const ran: string[] = [];
    const counting = (scenario: ScenarioDocument): Promise<ConformanceRun> => {
      ran.push(scenario.id);
      return replay(scenario);
    };
    render(<App run={counting} />);
    await screen.findByTestId('verdict');
    press('Run all');
    const library = screen.getByRole('navigation', { name: 'scenario library' });
    await waitFor(() => {
      expect(within(library).getByRole('status').textContent).toBe('15 passed');
    });
    expect(ran).toEqual([
      PROVIDER_ROUTER_ROUNDTRIP.id,
      ...SCENARIO_LIBRARY.map((entry) => entry.scenario.id),
    ]);
    fireEvent.click(runButtonFor(SAMPLE_PIPELINE.id));
    expect(screen.getByTestId('report-scenario').textContent).toBe(SAMPLE_PIPELINE.id);
    expect(ran).toHaveLength(16);
  });

  it('runs a different scenario on demand and reports on that one', async () => {
    // The acceptance criterion in one test: pick a scenario out of the library, it runs
    // over the same plumbing, and its report replaces the last one.
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    fireEvent.click(runButtonFor(SAMPLE_PIPELINE.id));

    await waitFor(() => {
      expect(screen.getByTestId('report-scenario').textContent).toBe(SAMPLE_PIPELINE.id);
    });
    const report = reportSection();
    // Three projects, none of them on the bus — the report has to say so out loud.
    expect(report.textContent).toContain('recordings, not live peers');
    expect(within(report).getByRole('heading', { name: SAMPLE_PIPELINE.title })).toBeTruthy();
    expect(within(report).getByTestId('verdict').textContent).toBe('Passed');
  });

  it('marks the console’s own predicates, and only those', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    fireEvent.click(runButtonFor('kcs:multi-authority'));
    await waitFor(() => {
      expect(screen.getByTestId('report-scenario').textContent).toContain('kcs:multi-authority');
    });
    const predicateOf = (id: string): string | null | undefined => {
      const list = screen.getByRole('list', { name: 'assertions' });
      fireEvent.click(within(list).getByRole('button', { name: new RegExp(`^${id}`) }));
      return screen.getByRole('article', { name: 'check' }).textContent;
    };
    expect(predicateOf('Normalization converges inside one domain')).toContain(
      'claims_converge from KCS §5',
    );
    const extension = predicateOf('Bytes that did not verify were rejected');
    expect(extension).toContain('replicated_bytes_verified is a console extension. Not KCS §5');
    expect(extension).toContain('KMI §7.1(c)');
    // A step out of `setup` was asked of somebody too.
    press(/^1\. Mint claim offline/);
    expect(screen.getByRole('article', { name: 'step' }).textContent).toContain(
      'analyzer:agent:pipeline',
    );
  });

  it('counts the same steps in a check as over the report', async () => {
    render(<App run={replay} scenario={SAMPLE_PIPELINE} />);
    await screen.findByTestId('verdict');
    // Its checks are written between its steps, and are not steps.
    expect(screen.getByRole('region', { name: 'at a glance' }).textContent).toContain('Steps10');
    expect(screen.getByRole('list', { name: 'assertions' }).textContent).toContain(
      'all 10 steps completed',
    );
  });

  it('narrows the checks to the ones that say something', async () => {
    render(<App run={replay} scenario={SAMPLE_PIPELINE} />);
    await screen.findByTestId('verdict');
    fireEvent.change(screen.getByRole('searchbox', { name: 'find in the checks' }), {
      target: { value: 'firewall' },
    });
    const checks = screen.getByRole('list', { name: 'assertions' });
    expect(within(checks).getAllByRole('listitem')).toHaveLength(3);
  });

  it('goes from a check to the step it rests on, and back', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    const check = screen.getByRole('article', { name: 'check' });
    fireEvent.click(within(check).getByRole('button', { name: '2. Completion' }));
    const step = screen.getByRole('article', { name: 'step' });
    expect(step.textContent).toContain('Step 2 · invoke · answered');
    fireEvent.click(within(step).getByRole('button', { name: 'Spent nothing' }));
    expect(screen.getByRole('article', { name: 'check' }).textContent).toContain(
      'cost_within_ceiling',
    );
  });

  it('lights the steps a check rests on, and follows the arrow keys along them', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    const steps = screen.getByRole('group', { name: 'steps' });
    const [first, second] = within(steps).getAllByRole('button');
    expect([first, second].map((each) => each?.classList.contains('lit'))).toEqual([false, true]);
    first?.focus();
    fireEvent.keyDown(steps, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(second);
    expect(screen.getByRole('article', { name: 'step' }).textContent).toContain('Completion');
  });

  it('re-runs the selected scenario when asked again', async () => {
    render(<App run={replay} />);
    const first = (await screen.findByTestId('report-id')).textContent;
    press('Run again');
    expect(screen.queryByTestId('verdict')).toBeNull();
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
  fireEvent.change(screen.getByRole('combobox', { name: /provider/i }), {
    target: { value: 'consumer:agent:composer' },
  });
}

describe('the capability explorer (manual mode)', () => {
  it('dials nobody until a request is composed and sent', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    await screen.findByRole('combobox', { name: /provider/i });
    expect(screen.queryByTestId('verdict')).toBeNull();
  });

  it('browses the plane-typed ports a provider advertises, priced and addressed', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    await screen.findByRole('combobox', { name: /provider/i });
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
    await screen.findByRole('combobox', { name: /provider/i });
    chooseSampleProvider();
    fireEvent.change(screen.getByRole('textbox', { name: /input 1 · knowledge/ }), {
      target: { value: '{"mood":"elegiac"}' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'ceiling · budget units' }), {
      target: { value: '40' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect((await screen.findByTestId('report-scenario')).textContent).toContain('kcs:manual');
    const report = reportSection();
    // Routing, cost and grant come back through the same views a scenario's do.
    expect((await screen.findByTestId('tier-manual')).textContent).toBe('paid-model');
    expect(screen.getByTestId('cost-manual').textContent).toBe('24 budget units');
    expect(screen.getByTestId('manual-grant').textContent).toBe('the call was served');
    const answer = screen.getByTestId('manual-answer').textContent;
    press('Request');
    expect(screen.getByTestId('manual-request').textContent).toContain('"capability": "compose"');
    expect(answer).toContain('consumer:asset:blake3-5c0e33');
    // Stood in for, and the report says so — a manual green is not a claim about a live peer.
    expect(report.textContent).toContain('a recording stood in for the provider');
    expect(within(report).getAllByText(/fixtures.sample-provider/)).not.toHaveLength(
      0,
    );
    expect(within(report).getAllByTestId(/^observation-/).length).toBeGreaterThan(1);
  });

  it('fills the form from a request a scenario makes, and only when one is picked', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    const examples = await screen.findByRole('region', { name: 'examples' });
    expect(screen.queryByDisplayValue(/baritone/)).toBeNull();
    fireEvent.click(within(examples).getByRole('button', { name: /^narrate/ }));
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: /provider/i }).value).toBe(
      'analyzer:agent:pipeline',
    );
    expect(screen.getByDisplayValue(/baritone/)).toBeTruthy();
    press('Send');
    expect((await screen.findByTestId('verdict')).textContent).toBe('Answered');
  });

  it('keeps each answer to go back to', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    const examples = await screen.findByRole('region', { name: 'examples' });
    fireEvent.click(within(examples).getByRole('button', { name: /^narrate/ }));
    press('Send');
    await screen.findByTestId('verdict');
    chooseSampleProvider();
    press('Send');
    const sent = await screen.findByRole('region', { name: 'sent from here' });
    expect(within(sent).getAllByRole('button')).toHaveLength(2);
    fireEvent.click(within(sent).getByRole('button', { name: /^narrate/ }));
    expect(within(reportSection()).getByRole('heading', { name: /^narrate, asked of/ })).toBeTruthy();
  });

  it('refuses to send a port payload that is not JSON, before anybody is dialed', async () => {
    render(<App mode="manual" run={replay} discover={noRegistrations} />);
    await screen.findByRole('combobox', { name: /provider/i });
    chooseSampleProvider();
    fireEvent.change(screen.getByRole('textbox', { name: /input 1 · knowledge/ }), {
      target: { value: '{oops' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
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
    expect(within(feed).getAllByText('Claim').length).toBeGreaterThan(0);
    expect(within(feed).getAllByText('Media').length).toBeGreaterThan(0);
    expect(within(feed).getAllByText(/producer:world:sample:ent:item-alpha/).length,
    ).toBeGreaterThan(0);
    // Nothing was run, so there is no report — a watch produces observations, not verdicts.
    expect(screen.queryByTestId('verdict')).toBeNull();
  });

  it('renders every emitted control-plane field and leaves a silent provider absent', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    const feed = await sweptFeed();
    expect(within(feed).getByText('invoke media.analyse@1.2.0')).toBeTruthy();
    // KCS §9(e): `tier` is the provenance trust tier and no other axis — this emitter used
    // to put a ladder rung (`local-model`) in it, which is a non-conformant record. And the
    // spend is printed in the unit the emitter stated (§9c), never in the observer's own.
    expect(within(feed).getByText('acquired')).toBeTruthy();
    expect(within(feed).getByText('18 consumer:credit')).toBeTruthy();
    expect(within(feed).getByText('ok')).toBeTruthy();
    expect(within(feed).getByText(/consumer:agent:composer → processor:agent:ingest/)).toBeTruthy();
    expect(screen.getByTestId('source-producer:agent:publisher').textContent).toContain(
      'does not record its calls',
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
    ).toContain('does not record its calls');
    expect(screen.getByTestId('source-processor:agent:ingest').textContent).toContain(
      'records its calls',
    );
  });

  it('filters the feed by plane, world and participant', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    await sweptFeed();
    expect(screen.getByTestId('feed-count').textContent).toBe('4 of 4');

    fireEvent.change(screen.getByRole('combobox', { name: /plane/ }), {
      target: { value: 'media' },
    });
    expect(screen.getByTestId('feed-count').textContent).toBe('1 of 4');

    fireEvent.change(screen.getByRole('combobox', { name: /plane/ }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: /participant/ }), {
      target: { value: 'producer:agent:publisher' },
    });
    expect(screen.getByTestId('feed-count').textContent).toBe('1 of 4');

    // A time the whole sweep predates: the feed narrows to nothing rather than ignoring it.
    fireEvent.change(screen.getByRole('combobox', { name: /participant/ }), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'since' }), {
      target: { value: 'a time…' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'since when' }), {
      target: { value: '2026-07-23T00:00:00.000Z' },
    });
    expect(screen.getByTestId('feed-count').textContent).toBe('0 of 4');
  });

  it('counts a record read twice as one event, and says it was read again', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    await sweptFeed();
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }));
    await waitFor(() => {
      expect(screen.getAllByText('read 2 times, unchanged')).toHaveLength(4);
    });
    expect(screen.getByTestId('feed-count').textContent).toBe('4 of 4');
  });

  it('shows the whole record of the event that is picked', async () => {
    render(<App mode="monitor" run={replay} observe={watchStandins} />);
    await sweptFeed();
    press('invoke media.analyse@1.2.0');
    expect(screen.getByRole('region', { name: 'event' }).textContent).toContain(
      '4bf92f3577b34da6a3ce929d0e0e4736',
    );
  });

  const RECORDED: MonitorSource = {
    identity: 'example:agent:one',
    worlds: [],
    emitsTelemetry: true,
    standin: 'fixtures/one.json',
  };

  it('says there is nothing to watch, and how there would be, before anything else', () => {
    render(
      <Monitor
        sources={[]}
        events={[]}
        busy={false}
        lookedAt="2026-07-22T11:00:00.000Z"
        onRefresh={() => undefined}
      />,
    );
    expect(screen.getByText('No peer publishes a stream to watch')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Go live' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'at a glance' })).toBeNull();
  });

  it('looks by itself once it is live, and stops when paused', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    try {
      const onRefresh = vi.fn();
      render(<Monitor sources={[RECORDED]} events={[]} busy={false} onRefresh={onRefresh} />);
      // Nothing it watches is live, so it does not ask on a timer until it is told to.
      act(() => void vi.advanceTimersByTime(20_000));
      expect(onRefresh).not.toHaveBeenCalled();
      press('Go live');
      act(() => void vi.advanceTimersByTime(20_000));
      expect(onRefresh).toHaveBeenCalledTimes(4);
      press('Pause');
      act(() => void vi.advanceTimersByTime(20_000));
      expect(onRefresh).toHaveBeenCalledTimes(4);
      // And a tab that was left open stops by itself.
      press('Go live');
      act(() => void vi.advanceTimersByTime(600_000));
      const looked = onRefresh.mock.calls.length;
      act(() => void vi.advanceTimersByTime(600_000));
      expect(onRefresh).toHaveBeenCalledTimes(looked);
      expect(screen.getByRole('button', { name: 'Go live' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the shipped scenario, rendered', () => {
  it('runs it on mount and reports that it passed', async () => {
    render(<App run={replay} />);
    expect((await screen.findByTestId('verdict')).textContent).toBe('Passed');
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
    await screen.findByTestId('verdict');
    press('2. Completion, answered');
    expect((await screen.findByTestId('tier-completion')).textContent).toBe('placeholder');
    expect((await screen.findByTestId('cost-completion')).textContent).toBe('0 budget units');
  });

  it('shows every assertion with its verdict and the log slice under it', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    const rows = within(screen.getByRole('list', { name: 'assertions' })).getAllByRole('listitem');
    expect(rows.map((row) => row.className)).toEqual(['pass', 'pass', 'pass', 'pass']);
    // A verdict nobody can audit is an opinion: each one names the steps that convinced it.
    expect(screen.getByTestId('support-served-by-the-zero-spend-tier').textContent).toBe(
      '2. Completion',
    );
  });

  it('renders the observation timeline, stamped and with the ids each entry touched', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    press(/^Log/);
    const timeline = screen.getByRole('table', { name: 'observation timeline' });
    const first = within(timeline).getByTestId('observation-1');
    expect(first.querySelector('time')?.dateTime).toBe('2026-07-22T00:00:00.000Z');
    expect(first.textContent).toContain('Discovery');
    expect(within(timeline).getAllByTestId(/^observation-/).length).toBeGreaterThan(1);
  });

  it('names the address it dialed directly', async () => {
    render(<App run={replay} />);
    await screen.findByTestId('verdict');
    press(/^Participants/);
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
    expect((await screen.findByTestId('verdict')).textContent).toBe('Failed');
    expect(screen.getAllByRole('alert')[0]?.textContent).toMatch(/provider-router at/);
  });
});
