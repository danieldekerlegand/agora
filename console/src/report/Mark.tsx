import type { Standing } from './read.ts';

export type MarkOf = Standing | 'running' | 'waiting';

/** A shape for each standing, so that none of them is told by colour alone. */
const SHAPES: Record<MarkOf, string> = {
  pass: 'M4.5 8.2 7 10.7l4.7-5.2',
  refused: 'M5 8h6',
  fail: 'M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2',
  skipped: 'M8 8h.01',
  running: 'M8 2a6 6 0 0 1 6 6',
  waiting: '',
};

export function Mark({ of }: { of: MarkOf }) {
  return (
    <svg className={`mark is-${of}`} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" />
      <path d={SHAPES[of]} />
    </svg>
  );
}
