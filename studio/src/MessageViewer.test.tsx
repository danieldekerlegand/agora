import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ExchangeRecord } from '../../console/src/kcs/exchange.ts';
import { MessageAnimator, MessageViewer } from './MessageViewer.tsx';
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

describe('MessageViewer', () => {
  it('plays a message that arrived before the graph had its connection', () => {
    const spans = [span('early')];
    const { rerender } = render(<MessageViewer topology={{ nodes: [], edges: [] }} spans={spans} />);
    expect(screen.queryByRole('listitem')).toBeNull();
    rerender(<MessageViewer topology={graph} spans={spans} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('plays each message once, however often the page redraws or the graph is read again', () => {
    let clock = 1_000;
    const again = () => ({ nodes: [...graph.nodes], edges: [...graph.edges] });
    const view = (spans: ExchangeRecord[]) => (
      <MessageViewer topology={again()} spans={spans} durationMs={100} now={() => clock} />
    );
    const { rerender } = render(view([span('first')]));
    clock = 1_050;
    rerender(view([span('first'), span('second')]));
    const progress = screen.getAllByRole('listitem').map((item) => item.dataset.progress);
    expect(progress).toEqual(['0.5', '0']);
    const packets = document.querySelectorAll<HTMLElement>('.studio-message-packet');
    expect([...packets].map(({ style }) => style.left)).toEqual(['50%', '0%']);
    const [, second] = screen.getAllByRole('button');
    clock = 1_120;
    rerender(view([span('first'), span('second'), span('third')]));
    const flying = screen.getAllByRole('button').map((item) => item.getAttribute('aria-label'));
    expect(flying).toEqual(['inspect message second', 'inspect message third']);
    // The same element, or a click under way on it would be lost.
    expect(screen.getAllByRole('button')[0]).toBe(second);
  });

  it('shows an in-flight message on the mapped edge and stays idle without telemetry', () => {
    const { unmount } = render(
      <MessageViewer topology={graph} spans={[span('first')]} now={() => 2_000} />,
    );
    expect(screen.getByRole('listitem').getAttribute('data-edge')).toBe('caller→provider');

    unmount();
    render(<MessageViewer topology={graph} now={() => 2_000} />);
    expect(screen.getByText('no messages in flight')).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'message payload inspector' })).toBeNull();
  });

  it('shows the selected span payload and metadata without fabricating a payload', () => {
    const { unmount } = render(
      <MessageViewer topology={graph} spans={[span('inspect', { prompt: 'hello' })]} now={() => 2_000} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'inspect message inspect' }));

    const inspector = screen.getByRole('complementary', { name: 'message payload inspector' });
    expect(inspector.textContent).toContain('caller → provider');
    expect(inspector.textContent).toContain('a2a');
    // KGP §3.2's fixed form, which §9(b) reuses rather than re-minting: UTC, `Z`, milliseconds.
    expect(inspector.textContent).toContain('2026-08-21T19:00:00.000Z');
    expect(inspector.textContent).toContain('42ms');
    expect(inspector.textContent).toContain('"prompt": "hello"');
    unmount();
  });
});
