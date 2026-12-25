/**
 * What the stage shows for a backbone — the empty first-run state, and a cast that is exactly
 * the data the caller passed in.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Stage } from './Stage.tsx';
import { backboneOf, EMPTY_BACKBONE } from './backbone.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('an unconfigured stage', () => {
  it('says plainly that there is nothing, rather than pretending to load', () => {
    render(<Stage backbone={EMPTY_BACKBONE} />);
    const empty = screen.getByRole('status');
    expect(empty.textContent).toContain('0 participants · 0 connections');
    expect(screen.queryAllByRole('list')).toEqual([]);
    expect(screen.queryAllByRole('listitem')).toEqual([]);
  });
});

describe('a configured stage', () => {
  const backbone = backboneOf({
    participants: [
      { identity: 'example:agent:alpha', label: 'Alpha', capabilities: ['summarize.text'] },
      { identity: 'example:service:beta' },
    ],
    connections: [{ from: 'example:agent:alpha', to: 'example:service:beta', transport: 'a2a' }],
  });

  it('lists every participant the caller supplied, and nothing else', () => {
    render(<Stage backbone={backbone} />);
    const listed = within(screen.getByRole('list', { name: 'participants' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '');
    expect(listed).toHaveLength(2);
    expect(listed[0]).toContain('Alpha');
    expect(listed[0]).toContain('summarize.text');
    expect(listed[1]).toContain('example:service:beta');
  });

  it('draws the links between them as observed facts, and offers only a closer look', () => {
    render(<Stage backbone={backbone} />);
    const edges = within(screen.getByRole('list', { name: 'connections' }))
      .getAllByRole('listitem')
      .map((edge) => edge.textContent ?? '');
    expect(edges).toHaveLength(1);
    expect(edges[0]).toContain('a2a');
    // One button for each participant, which picks what the page shows. None acts on the fabric.
    const [alpha, beta, ...more] = screen.getAllByRole('button');
    const listed = within(screen.getByRole('list', { name: 'whose documents' }));
    expect(more).toEqual(listed.getAllByRole('button'));
    for (const link of screen.queryAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^#studio-/);
    }

    fireEvent.click(beta!);
    const chosen = screen.getByRole('region', { name: 'selected participant' });
    expect(chosen.textContent).toContain('Called byAlpha');
    expect(more.map((each) => each.getAttribute('aria-pressed'))).toEqual(['false', 'true']);

    fireEvent.click(more[0]!);
    expect(alpha?.getAttribute('aria-pressed')).toBe('true');
    expect(chosen.textContent).toContain('Callsexample:service:beta');
    fireEvent.click(alpha!);
    expect(screen.queryByRole('region', { name: 'selected participant' })).toBeNull();
  });

  it('follows a whole call across the map from any message in it', () => {
    const step = (id: string, caller: string, callee: string, second: number) => ({
      caller,
      callee,
      status: 'ok' as const,
      started_at: `2026-08-21T19:00:0${second}.000Z`,
      ended_at: `2026-08-21T19:00:0${second}.040Z`,
      refs: [],
      defects: [],
      trace: { trace_id: id },
    });
    const fabric = backboneOf({
      participants: ['a', 'b', 'c'].map((identity) => ({ identity })),
      connections: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'a', to: 'c' },
      ],
    });
    // Listed out of order, with another request's message among them.
    const spans = [step('one', 'b', 'c', 2), step('two', 'a', 'c', 1), step('one', 'a', 'b', 0)];
    render(<Stage backbone={fabric} spans={spans} />);

    fireEvent.click(screen.getByRole('button', { name: /^b → c/ }));
    const steps = within(screen.getByRole('list', { name: 'the whole call' }));
    expect(steps.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '1 a → b 40 ms',
      '2 b → c 40 ms',
    ]);
    const labels = () => [...document.querySelectorAll('.studio-line-step')].map((e) => e.textContent);
    expect(labels()).toEqual(['1', '2']);
    expect(screen.getByRole('region', { name: 'call timeline' }).textContent).toBe(
      'One call in 2 steps, 2.0 s from start to end12',
    );

    // Picking a participant puts the call away.
    fireEvent.click(screen.getByRole('button', { name: /^c, not watched/ }));
    expect(labels()).toEqual([]);
    expect(screen.queryByRole('complementary')).toBeNull();
  });
});
