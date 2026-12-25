import type { ConnectionStatus } from './connection.ts';

/** A shape for each status, so that none of them is told by colour alone. */
const SHAPES: Record<ConnectionStatus, string> = {
  up: 'M6 1a5 5 0 1 0 0 10A5 5 0 1 0 6 1z',
  degraded: 'M6 1 11.5 11H.5z',
  down: 'M1 3l2-2 3 3 3-3 2 2-3 3 3 3-2 2-3-3-3 3-2-2 3-3z',
  unknown: 'M6 1a5 5 0 1 0 0 10A5 5 0 1 0 6 1zM6 3a3 3 0 1 1 0 6A3 3 0 1 1 6 3z',
  unwatchable: 'M1 4.8h10v2.4H1z',
};

export function StatusIcon({ status }: { status: ConnectionStatus }) {
  return (
    <svg className={`studio-status-icon studio-is-${status}`} viewBox="0 0 12 12" aria-hidden="true">
      <path d={SHAPES[status]} fillRule="evenodd" />
    </svg>
  );
}
