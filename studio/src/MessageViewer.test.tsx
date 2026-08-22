import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MessageAnimator, MessageViewer } from './MessageViewer.tsx';
import { topologyOf } from './topology.ts';

const graph = topologyOf({
  observed: {
    participants: [{ identity: 'caller' }, { identity: 'provider' }],
    connections: [{ from: 'caller', to: 'provider', transport: 'a2a' }],
  },
});

const span = (id: string, payload?: unknown) => ({
  id,
  caller: 'caller',
  provider: 'provider',
  verb: 'invoke',
  started_at: '2026-08-21T19:00:00Z',
  duration_ms: 42,
  entities: [],
  ...(payload === undefined ? {} : { payload }),
});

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

describe('MessageViewer', () => {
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
    expect(inspector.textContent).toContain('2026-08-21T19:00:00Z');
    expect(inspector.textContent).toContain('42ms');
    expect(inspector.textContent).toContain('"prompt": "hello"');
    unmount();
  });
});
