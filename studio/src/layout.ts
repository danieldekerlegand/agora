/**
 * Where the map puts each participant, and the path each connection takes between them.
 *
 * Callers sit left of whoever they call. A connection that crosses a column in between gets a row
 * of its own there, so its line passes between the cards and never behind one.
 */
import type { Topology } from './topology.ts';

/** How tall a card is, and how far apart the rows may be, squeezed or with room to spare. */
const ROOMY = { height: 60, row: { min: 72, max: 104 } };
/** Names alone, for a map that would not fit otherwise. */
const COMPACT = { height: 34, row: { min: 44, max: 60 } };
/** How far apart two lines leave the side of a card, where there is room for it. */
const PORT = 12;
const WIDE = { card: { min: 172, max: 240 }, gap: { min: 72, max: 200 }, pad: 16 };
/** On a phone: names over two lines, and nothing written on the lines. */
const NARROW = { card: { min: 92, max: 160 }, gap: { min: 20, max: 60 }, pad: 8 };
/** The room below the cards for each call that goes back past other participants. */
const AROUND = 16;
const PHONE = { below: 480, height: 48, row: { min: 58, max: 84 } };

export interface Point {
  x: number;
  y: number;
}

/** One cubic curve: where it starts, its two control points, and where it ends. */
export type Curve = readonly [Point, Point, Point, Point];

export interface MapLayout {
  width: number;
  height: number;
  /** Whether each card holds a name and nothing else. */
  compact: boolean;
  /** Whether it is drawn for a phone, where there is no room for words on the lines. */
  narrow: boolean;
  /** The size of every participant's card. */
  card: { width: number; height: number };
  /** The top left corner of each participant's card. */
  cards: ReadonlyMap<string, Point>;
  /** The path of each connection, in the order the topology lists them. */
  routes: readonly (readonly Curve[])[];
}

/** The map for this much room. What will not fit in it is drawn at its smallest and overflows. */
export function layoutOf(topology: Topology, available: number, tall = 0): MapLayout {
  const narrow = available < PHONE.below;
  const { card: CARD, gap: GAP, pad: PAD } = narrow ? NARROW : WIDE;
  const ids = topology.nodes.map(({ identity }) => identity);
  const rank = ranksOf(ids, topology.edges);
  const columns: string[][] = Array.from({ length: Math.max(0, ...rank.values()) + 1 }, () => []);
  for (const id of ids) columns[rank.get(id)!]!.push(id);

  // A connection's stops: its two ends, and its own row in every column between them.
  const stops = topology.edges.map(({ from, to }, index) => {
    const [start, end] = [rank.get(from), rank.get(to)];
    if (start === undefined || end === undefined) return [];
    const between = [];
    for (let column = start + 1; column < end; column++) {
      const stop = `${index}\u0000${column}`;
      columns[column]!.push(stop);
      between.push(stop);
    }
    return [from, ...between, to];
  });
  untangle(columns, stops);

  const rows = Math.max(1, ...columns.map((column) => column.length));
  const isAround = (path: readonly string[]) =>
    path.length > 0 && rank.get(path[0]!)! - rank.get(path.at(-1)!)! > 1;
  const goingAround = stops.filter(isAround).length;
  // And half as much again below the last, for the label on it.
  const around = goingAround && (goingAround + 0.5) * AROUND;
  const rowsFit = tall > 0 ? (tall - around - 2 * PAD) / rows : ROOMY.row.min + 10;
  const compact = narrow || rowsFit < ROOMY.row.min;
  const { height: cardHeight, row } = narrow ? PHONE : compact ? COMPACT : ROOMY;
  const rowHeight = Math.min(row.max, Math.max(row.min, rowsFit));
  const gaps = Math.max(1, columns.length - 1);
  const roomy = (available - 2 * PAD - (columns.length - 1) * GAP.min) / columns.length;
  const card = { width: Math.min(CARD.max, Math.max(CARD.min, Math.floor(roomy))), height: cardHeight };
  const cardsWide = columns.length * card.width + 2 * PAD;
  const gap = Math.min(GAP.max, Math.max(GAP.min, (available - cardsWide) / gaps));
  const needed = cardsWide + (columns.length - 1) * gap;
  const width = Math.max(available, needed);
  const cardsTall = rows * rowHeight + 2 * PAD;
  const height = cardsTall + around;

  const at = new Map<string, Point>();
  columns.forEach((column, c) => {
    const top = (cardsTall - column.length * rowHeight + rowHeight - card.height) / 2;
    column.forEach((id, row) => {
      at.set(id, { x: (width - needed) / 2 + PAD + c * (card.width + gap), y: top + row * rowHeight });
    });
  });

  // Lines share the side of a card in the order of where they go, so they do not cross there.
  const leaving = new Map<string, { edge: number; toward: number }[]>();
  const arriving = new Map<string, { edge: number; toward: number }[]>();
  stops.forEach((path, edge) => {
    if (path.length === 0) return;
    const [from, to] = [path[0]!, path.at(-1)!];
    const next = { edge, toward: at.get(path[1]!)!.y };
    const last = { edge, toward: at.get(path.at(-2)!)!.y };
    leaving.set(from, [...(leaving.get(from) ?? []), next]);
    arriving.set(to, [...(arriving.get(to) ?? []), last]);
  });
  const shift = (lines: { edge: number; toward: number }[], edge: number): number => {
    const order = [...lines].sort((a, b) => a.toward - b.toward).findIndex((line) => line.edge === edge);
    const apart = Math.min(PORT, (card.height - 16) / lines.length);
    return (order - (lines.length - 1) / 2) * apart;
  };

  let below = cardsTall - PAD / 2;
  return {
    width,
    height,
    compact,
    narrow,
    card,
    cards: new Map(ids.map((id) => [id, at.get(id)!])),
    routes: stops.map((path, edge) => {
      if (path.length === 0) return [];
      const ends = [shift(leaving.get(path[0]!)!, edge), shift(arriving.get(path.at(-1)!)!, edge)];
      const corners = path.map((stop) => at.get(stop)!);
      if (!isAround(path)) return routeOf(corners, card, ends as [number, number]);
      below += AROUND;
      return routeAround(corners as [Point, Point], card, ends as [number, number], below);
    }),
  };
}

/** How many calls deep each participant is. A call back to an earlier one does not count. */
function ranksOf(ids: readonly string[], edges: Topology['edges']): Map<string, number> {
  const known = new Set(ids);
  const calls = new Map<string, string[]>(ids.map((id) => [id, []]));
  const called = new Set<string>();
  for (const { from, to } of edges) {
    if (from === to || !known.has(from) || !known.has(to)) continue;
    calls.get(from)!.push(to);
    called.add(to);
  }

  // Depth first, so that whoever is still being visited is a caller further up.
  const order: string[] = [];
  const forward = new Map<string, string[]>();
  const visiting = new Set<string>();
  const visit = (id: string): void => {
    if (forward.has(id)) return;
    visiting.add(id);
    const onward = calls.get(id)!.filter((to) => !visiting.has(to));
    forward.set(id, onward);
    onward.forEach(visit);
    visiting.delete(id);
    order.unshift(id);
  };
  ids.filter((id) => !called.has(id)).forEach(visit);
  ids.forEach(visit);

  const rank = new Map(ids.map((id) => [id, 0]));
  for (const id of order) {
    for (const to of forward.get(id)!) rank.set(to, Math.max(rank.get(to)!, rank.get(id)! + 1));
  }
  return rank;
}

/** Put each stop near the ones it is joined to, a few times over, so fewer lines cross. */
function untangle(columns: string[][], stops: readonly (readonly string[])[]): void {
  const joined = new Map<string, string[]>();
  for (const path of stops) {
    for (let at = 1; at < path.length; at++) {
      const [a, b] = [path[at - 1]!, path[at]!];
      joined.set(a, [...(joined.get(a) ?? []), b]);
      joined.set(b, [...(joined.get(b) ?? []), a]);
    }
  }
  for (let sweep = 0; sweep < 6; sweep++) {
    // Measured from the middle of the column, since that is where each column is centred.
    const place = new Map<string, number>();
    const measure = (column: string[]) =>
      column.forEach((id, row) => place.set(id, row - (column.length - 1) / 2));
    columns.forEach(measure);
    for (const column of sweep % 2 ? [...columns].reverse() : columns) {
      const pull = new Map(
        column.map((id) => {
          const near = joined.get(id) ?? [];
          const sum = near.reduce((total, other) => total + place.get(other)!, 0);
          return [id, near.length > 0 ? sum / near.length : place.get(id)!];
        }),
      );
      column.sort((a, b) => pull.get(a)! - pull.get(b)!);
      measure(column);
    }
  }
}

/** The curves through a connection's stops, given the top left corner of each. */
function routeOf(
  corners: readonly Point[],
  card: MapLayout['card'],
  [leaves, arrives]: readonly [number, number],
): Curve[] {
  const curves: Curve[] = [];
  const middle = card.height / 2;
  for (let at = 1; at < corners.length; at++) {
    const [a, b] = [corners[at - 1]!, corners[at]!];
    const start = { x: a.x + card.width, y: a.y + middle + (at === 1 ? leaves : 0) };
    const end = { x: b.x, y: b.y + middle + (at === corners.length - 1 ? arrives : 0) };
    if (end.x > start.x) {
      if (at > 1) curves.push(line({ x: a.x, y: start.y }, start));
      const bend = (end.x - start.x) / 2;
      curves.push([start, { x: start.x + bend, y: start.y }, { x: end.x - bend, y: end.y }, end]);
    } else {
      // A call back to an earlier participant, or to itself, loops underneath.
      const below = Math.max(a.y, b.y) + card.height * 1.8;
      curves.push([start, { x: start.x + 60, y: below }, { x: end.x - 60, y: below }, end]);
    }
  }
  return curves;
}

/** A call back past other participants: out, along underneath everything, and in again. */
function routeAround(
  [from, to]: readonly [Point, Point],
  card: MapLayout['card'],
  [leaves, arrives]: readonly [number, number],
  below: number,
): Curve[] {
  const start = { x: from.x + card.width, y: from.y + card.height / 2 + leaves };
  const end = { x: to.x, y: to.y + card.height / 2 + arrives };
  const [right, left] = [{ x: start.x, y: below }, { x: end.x, y: below }];
  return [
    [start, { x: start.x + 20, y: start.y }, { x: right.x + 20, y: below }, right],
    line(right, left),
    [left, { x: left.x - 20, y: below }, { x: end.x - 20, y: end.y }, end],
  ];
}

const line = (from: Point, to: Point): Curve => [from, from, to, to];

/** The route as SVG path data. */
export function pathOf(route: readonly Curve[]): string {
  return route
    .map(([a, b, c, d], at) => {
      const start = at === 0 ? `M${a.x} ${a.y}` : '';
      return `${start}C${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`;
    })
    .join('');
}

/** The point a share of the way along the route, from 0 at the caller to 1 at the callee. */
export function pointAlong(route: readonly Curve[], progress: number): Point {
  const lengths = route.map(([a, , , d]) => Math.hypot(d.x - a.x, d.y - a.y));
  let left = Math.min(1, Math.max(0, progress)) * lengths.reduce((sum, length) => sum + length, 0);
  for (const [at, curve] of route.entries()) {
    const length = lengths[at]!;
    if (left <= length || at === route.length - 1) return onCurve(curve, length ? left / length : 0);
    left -= length;
  }
  return { x: 0, y: 0 };
}

function onCurve([a, b, c, d]: Curve, t: number): Point {
  const u = 1 - t;
  const mix = (p: number, q: number, r: number, s: number): number =>
    u * u * u * p + 3 * u * u * t * q + 3 * u * t * t * r + t * t * t * s;
  return { x: mix(a.x, b.x, c.x, d.x), y: mix(a.y, b.y, c.y, d.y) };
}
