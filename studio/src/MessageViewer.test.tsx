import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { MessageAnimator, MessageViewer, useMessageAnimation } from './MessageViewer.tsx';
import { TopologyGraph } from './TopologyGraph.tsx';
import { messagesOnTopology } from './messages.ts';
import { topologyOf } from './topology.ts';

const graph = topologyOf({
  observed: {
    participants: [{ identity: 'caller' }, { identity: 'provider' }],
    connections: [{ from: 'caller', to: 'provider', transport: 'a2a' }],
  },
});

// KCS §9(b)'s record. Correlation is W3C Trace Context (§9e), so `trace` is what
// distinguishes two records here — §9 mints no record id, and the viewer keys off the
// correlation rather than off an identifier the emitter was never asked to supply.
const span = (id: string, payload?: unknown): ExchangeRecord & { payload?: unknown } => ({
  caller: 'caller',
  callee: 'provider',
  verb: 'invoke',
  status: 'ok',
  started_at: '2026-08-21T19:00:00.000Z',
  ended_at: '2026-08-21T19:00:00.042Z',
  refs: [],
  defects: [],
  trace: { trace_id: id },
  ...(payload === undefined ? {} : { payload }),
});

afterEach(cleanup);

describe('MessageAnimator', () => {
  it('starts a new span on its edge and clears it after the deterministic duration', () => {
    const animator = new MessageAnimator(graph, { durationMs: 100 });
    animator.accept([span('first')], 1_000);

    expect(animator.snapshot(1_000)).toHaveLength(1);
    expect(animator.snapshot(1_050)[0]?.progress).toBe(0.5);
    expect(animator.snapshot(1_100)).toEqual([]);
  });

  it('keeps idle edges empty and does not duplicate an incremental stream', () => {
    const animator = new MessageAnimator(graph, { durationMs: 100 });
    const first = span('first');
    animator.accept([first], 1_000);
    animator.accept([first], 1_010);

    const active = animator.snapshot(1_010);
    expect(active).toHaveLength(1);
    expect(active[0]?.message.edge).toMatchObject({ from: 'caller', to: 'provider' });
    expect(graph.edges.filter((edge) => edge.from === 'provider' && edge.to === 'caller')).toEqual([]);
  });
});

describe('a long-lived page', () => {
  it('forgets a message the host no longer supplies, and never one it does', () => {
    const animator = new MessageAnimator(graph, { durationMs: 1 });
    animator.accept([span('old'), span('kept')], 0);
    animator.snapshot(10);
    animator.accept([span('kept')], 20);
    expect(animator.snapshot(20)).toEqual([]);
    animator.accept(null, 25);
    animator.accept([span('kept')], 26);
    expect(animator.snapshot(26)).toEqual([]);
    animator.accept([span('old'), span('kept')], 30);
    expect(animator.snapshot(30)).toHaveLength(1);
  });
});

describe('messages on the map', () => {
  const packets = () => document.querySelectorAll('.studio-lines .studio-packet');

  it('plays a message that arrived before the graph had its connection', () => {
    const spans = [span('early')];
    const { rerender } = render(<TopologyGraph topology={{ nodes: [], edges: [] }} spans={spans} />);
    expect(packets()).toHaveLength(0);
    rerender(<TopologyGraph topology={graph} spans={spans} />);
    expect(packets()).toHaveLength(1);
  });

  it('plays each message once, however often the page redraws or the graph is read again', () => {
    let clock = 1_000;
    const options = { durationMs: 100, now: () => clock };
    const readAgain = (...ids: string[]) => ({
      spans: ids.map((id) => span(id)),
      topology: { nodes: [...graph.nodes], edges: [...graph.edges] },
    });
    const { result, rerender } = renderHook(
      ({ spans, topology }) => useMessageAnimation(spans, topology, options),
      { initialProps: readAgain('first') },
    );
    const flying = () =>
      result.current.map(({ message, progress }) => [message.span.trace?.trace_id, progress]);
    clock = 1_050;
    rerender(readAgain('first', 'second'));
    expect(flying()).toEqual([
      ['first', 0.5],
      ['second', 0],
    ]);
    clock = 1_120;
    rerender(readAgain('first', 'second', 'third'));
    expect(flying()).toEqual([
      ['second', 0.7],
      ['third', 0],
    ]);
  });

  it('does not play old messages again when a message is closed', async () => {
    const spans = [span('old')];
    const props = { topology: graph, spans };
    const [message] = messagesOnTopology(spans, graph).messages;
    const { rerender } = render(<TopologyGraph {...props} />);
    expect(packets()).toHaveLength(1);
    await waitFor(() => expect(packets()).toHaveLength(0), { timeout: 5_000 });
    rerender(<TopologyGraph {...props} call={[message!]} />);
    rerender(<TopologyGraph {...props} />);
    expect(packets()).toHaveLength(0);
  });

  it('plays only the newest of a backlog on each connection', () => {
    render(<TopologyGraph topology={graph} spans={[span('a'), span('b'), span('c')]} />);
    expect(packets()).toHaveLength(1);
  });
});

describe('MessageViewer', () => {
  const traces = () => {
    const seen = [];
    for (const row of screen.queryAllByRole('button', { name: /caller → provider/ })) {
      fireEvent.click(row);
      const inspector = screen.getByRole('complementary', { name: 'message payload inspector' });
      seen.push(/Trace(.*)Payload/.exec(inspector.textContent ?? '')?.[1]);
    }
    return seen;
  };

  it('lists what crossed the fabric, newest first, and says when nothing has', () => {
    const { rerender } = render(<MessageViewer topology={graph} />);
    expect(screen.getByText(/no messages yet/i)).toBeTruthy();
    expect(screen.queryByRole('complementary')).toBeNull();

    rerender(<MessageViewer topology={graph} spans={[span('first'), span('second')]} />);
    expect(screen.getAllByRole('listitem')[0]?.getAttribute('data-edge')).toBe('caller→provider');
    expect(traces()).toEqual(['second', 'first']);
  });

  it('holds still under a pointer, counts what it is holding back, and then catches up', () => {
    const view = (...ids: string[]) => (
      <MessageViewer topology={graph} spans={ids.map((id) => span(id))} />
    );
    const { rerender } = render(view('first'));
    const list = screen.getByRole('list', { name: 'messages, newest first' });
    fireEvent.pointerEnter(list);
    rerender(view('first', 'second', 'third'));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Paused · 2 new')).toBeTruthy();
    fireEvent.pointerLeave(list);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText(/paused/i)).toBeNull();
  });

  it('says so on the row when a call did not work', () => {
    render(<MessageViewer topology={graph} spans={[{ ...span('no'), status: 'refused' }]} />);
    expect(screen.getByRole('listitem').textContent).toContain('refused');
  });

  it('shows the selected span payload and metadata without fabricating a payload', () => {
    render(<MessageViewer topology={graph} spans={[span('bare'), span('full', { prompt: 'hello' })]} />);
    const [full, bare] = screen.getAllByRole('button', { name: /caller → provider/ });
    fireEvent.click(full!);
    const inspector = screen.getByRole('complementary', { name: 'message payload inspector' });
    expect(inspector.textContent).toContain('caller → provider');
    expect(inspector.textContent).toContain('a2a');
    // KGP §3.2's fixed form, which §9(b) reuses rather than re-minting: UTC, `Z`, milliseconds.
    expect(within(inspector).getByTitle('2026-08-21T19:00:00.000Z').textContent).toMatch(/:00\.000$/);
    expect(inspector.textContent).toContain('42 ms');
    expect(inspector.textContent).toContain('"prompt": "hello"');

    fireEvent.click(bare!);
    expect(inspector.textContent).toContain('not included in telemetry');
    fireEvent.click(screen.getByRole('button', { name: 'Close message' }));
    expect(screen.queryByRole('complementary')).toBeNull();
  });
});
