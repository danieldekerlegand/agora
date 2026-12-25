import { describe, expect, it } from 'vitest';

import { layoutOf, pathOf, pointAlong } from './layout.ts';
import { topologyOf } from './topology.ts';

function fabric(links: string, alone: string[] = []) {
  const connections = links.split(' ').filter(Boolean).map((link) => {
    const [from = '', to = ''] = link.split('>');
    return { from, to };
  });
  const ids = [...new Set([...connections.flatMap(({ from, to }) => [from, to]), ...alone])];
  return topologyOf({ observed: { participants: ids.map((identity) => ({ identity })), connections } });
}

describe('layoutOf', () => {
  it('puts a caller left of whoever it calls, however the calls are listed', () => {
    const { cards } = layoutOf(fabric('b>c a>b a>c'), 900);
    expect(cards.get('a')!.x).toBeLessThan(cards.get('b')!.x);
    expect(cards.get('b')!.x).toBeLessThan(cards.get('c')!.x);
  });

  it('never runs a line behind a card, or lays one card on another', () => {
    const { card, cards, routes } = layoutOf(fabric('a>b a>c a>d a>e b>e e>f a>f'), 900);
    const boxes = [...cards.values()];
    const over = (x: number, y: number) =>
      boxes.some((box) => x > box.x + 1 && x < box.x + card.width - 1 && y > box.y && y < box.y + card.height);
    for (const route of routes) {
      for (let step = 0; step <= 50; step++) {
        const { x, y } = pointAlong(route, step / 50);
        expect(over(x, y)).toBe(false);
      }
    }
    expect(new Set(boxes.map(({ x, y }) => `${x},${y}`)).size).toBe(boxes.length);
  });

  it('copes with calls in a circle, a call to itself, and a participant nobody calls', () => {
    const { cards, routes } = layoutOf(fabric('a>b b>a c>c', ['d']), 900);
    expect([...cards.keys()].sort()).toEqual(['a', 'b', 'c', 'd']);
    for (const route of routes) expect(pathOf(route)).toMatch(/^M[\d.]+ [\d.]+C[^NaN]+$/);
  });

  it('takes a call back past others around underneath them', () => {
    const { card, cards, height, routes } = layoutOf(fabric('a>b b>c c>a'), 900);
    const lowest = Math.max(...[...cards.values()].map(({ y }) => y + card.height));
    const { y } = pointAlong(routes[2]!, 0.5);
    expect(y).toBeGreaterThan(lowest);
    expect(y).toBeLessThan(height);
  });

  it('uses the room it has, and asks for more than it has rather than squeeze', () => {
    expect(layoutOf(fabric('a>b'), 900).width).toBe(900);
    expect(layoutOf(fabric('a>b b>c c>d'), 600).width).toBeGreaterThan(4 * 172);
  });

  it('gives lines that share the side of a card a place each, in the order they go', () => {
    const { routes } = layoutOf(fabric('a>b a>c a>d'), 900);
    const starts = routes.map((route) => pointAlong(route, 0).y);
    const ends = routes.map((route) => pointAlong(route, 1).y);
    const byEnd = [0, 1, 2].sort((a, b) => ends[a]! - ends[b]!);
    expect(new Set(starts).size).toBe(3);
    expect([...starts].sort((a, b) => a - b)).toEqual(byEnd.map((at) => starts[at]));
  });

  it('spreads out in a tall room, and keeps to names in a short one', () => {
    const wide = fabric('a>b a>c a>d a>e a>f a>g');
    const [tall, short] = [layoutOf(wide, 900, 600), layoutOf(wide, 900, 320)];
    expect([tall.compact, tall.height]).toEqual([false, 600]);
    expect([short.compact, short.height]).toEqual([true, 320]);
  });

  it('gets three deep on to a phone without scaling it down', () => {
    const phone = layoutOf(fabric('a>b b>c a>c'), 356, 300);
    expect(phone.narrow).toBe(true);
    expect(phone.width).toBe(356);
  });

  it('draws nothing for an empty fabric', () => {
    expect(layoutOf(fabric(''), 900).routes).toEqual([]);
  });
});

describe('pointAlong', () => {
  it('goes from the caller to the callee', () => {
    const { card, cards, routes } = layoutOf(fabric('a>b b>c a>c'), 900);
    const [from, to] = [cards.get('a')!, cards.get('c')!];
    const route = routes[2]!;
    const [start, end] = [pointAlong(route, 0), pointAlong(route, 1)];
    expect(start.x).toBeCloseTo(from.x + card.width);
    expect(end.x).toBeCloseTo(to.x);
    for (const [point, corner] of [[start, from], [end, to]] as const) {
      expect(point.y).toBeGreaterThan(corner.y);
      expect(point.y).toBeLessThan(corner.y + card.height);
    }
    expect(pointAlong(route, 0.5).x).toBeGreaterThan(from.x + card.width);
  });
});
