/** How names, times and durations read on the page. */
import { labelOf } from './backbone.ts';
import type { ConnectionStatus } from './connection.ts';
import type { Topology } from './topology.ts';

/** What to call each participant: its label, or its identity where nobody gave it one. */
export function namesIn({ nodes }: Pick<Topology, 'nodes'>): (identity: string) => string {
  const names = new Map(nodes.map((node) => [node.identity, labelOf(node)]));
  return (identity) => names.get(identity) ?? identity;
}

/** What each status is called, wherever it is shown. */
export const STATUS_WORDS: Record<ConnectionStatus, string> = {
  up: 'up',
  degraded: 'degraded',
  down: 'down',
  unknown: 'not watched',
  unwatchable: 'unwatchable',
};

/** A duration a human reads at a glance. Coarse on purpose: uptime is not a stopwatch. */
export function elapsed(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** A round trip: whole milliseconds, then seconds once they are easier to read. */
export function took(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** The time of day an emitted timestamp names, where the reader is. */
export function clockTime(at: string | undefined): string {
  const time = new Date(at ?? '');
  return Number.isNaN(time.getTime()) ? 'no time given' : time.toLocaleTimeString([], { hour12: false });
}

/** The same, to the millisecond. */
export function exactTime(at: string | undefined): string {
  const time = new Date(at ?? '');
  const ms = String(time.getMilliseconds()).padStart(3, '0');
  return Number.isNaN(time.getTime()) ? clockTime(at) : `${clockTime(at)}.${ms}`;
}

/** `1 call`, `2 calls`. */
export function counted(count: number, thing: string): string {
  return `${count.toLocaleString()} ${thing}${count === 1 ? '' : 's'}`;
}
