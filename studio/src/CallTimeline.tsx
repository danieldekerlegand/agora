/**
 * One call over time: a bar for each of its steps, and the replay that runs along them.
 *
 * The map and the timeline each draw the replay from the moment it began, so they keep step.
 */
import { useEffect, useState } from 'react';

import { durationMs } from '../../console/src/kcs/exchange.ts';
import { counted, took } from './format.ts';
import { pointAlong, type Curve } from './layout.ts';
import { hasFailed, isSameMessage, messageId, type CallSchedule, type TopologyMessage } from './messages.ts';

export interface ReplayProps {
  call: readonly TopologyMessage[];
  schedule: CallSchedule;
  /** When the replay began, by `performance.now()`. */
  began: number;
}

/** How long one run of the replay takes: slow enough to follow, however fast the call was. */
const runMs = (steps: number) => Math.min(8000, Math.max(2500, steps * 1000));
const PAUSE_MS = 600;

/** How far through the call the replay is, from 0 to 1. It rests at the end, then starts again. */
function useReplay({ call, began }: ReplayProps): number {
  const run = runMs(call.length);
  const read = () => Math.min(1, ((performance.now() - began) % (run + PAUSE_MS)) / run);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setProgress(read()), 33);
    return () => clearInterval(timer);
  }, [began, run]);
  return progress;
}

/** A dot on every line that was busy at that moment of the call. */
export function Replay({ routes, ...replay }: ReplayProps & { routes: readonly (readonly Curve[])[] }) {
  const now = useReplay(replay);
  return replay.schedule.steps.map(({ start, end }, at) => {
    if (now < start || now > end || end <= start) return null;
    const { x, y } = pointAlong(routes[at] ?? [], (now - start) / (end - start));
    return <circle key={at} className="studio-packet" cx={x} cy={y} r={6} />;
  });
}

/** `selected` is the step being read, and stands out from the others. */
export function CallTimeline({
  selected,
  ...replay
}: ReplayProps & { selected?: TopologyMessage | null }) {
  const { call, schedule } = replay;
  const lanes = lanesOf(schedule);
  const failed = call.filter(({ span }) => hasFailed(span)).length;
  return (
    <section className="studio-timeline" aria-label="call timeline">
      <p>
        <strong>
          {call.length === 1 ? 'One call' : `One call in ${counted(call.length, 'step')}`}
        </strong>
        {schedule.tookMs === undefined ? '' : `, ${took(schedule.tookMs)} from start to end`}
        {failed > 0 ? `, ${call.length === 1 ? call[0]!.span.status : `${failed} failed or refused`}` : ''}
      </p>
      {schedule.tookMs === undefined ? null : (
        <div className="studio-track" style={{ height: `${Math.max(...lanes) * 1.25 + 1.25}rem` }}>
          {call.map((step, at) => {
            const { span } = step;
            const { start, end } = schedule.steps[at]!;
            const taken = durationMs(span);
            return (
              <span
                key={messageId(span) ?? at}
                className="studio-span"
                data-failed={hasFailed(span)}
                data-selected={!selected || isSameMessage(step, selected)}
                style={{
                  top: `${lanes[at]! * 1.25}rem`,
                  left: `${start * 100}%`,
                  width: `${(end - start) * 100}%`,
                }}
              >
                {at + 1}
                {end - start > 0.12 && taken !== undefined ? ` · ${took(taken)}` : ''}
              </span>
            );
          })}
          <Playhead {...replay} />
        </div>
      )}
    </section>
  );
}

function Playhead(replay: ReplayProps) {
  return <span className="studio-playhead" style={{ left: `${useReplay(replay) * 100}%` }} />;
}

/** The first row each bar fits in without touching the one before it. */
function lanesOf({ steps }: CallSchedule): number[] {
  const free: number[] = [];
  return steps.map(({ start, end }) => {
    const open = free.findIndex((until) => until <= start);
    const lane = open < 0 ? free.length : open;
    // A short bar is drawn wide enough to hold its number.
    free[lane] = Math.max(end, start + 0.04);
    return lane;
  });
}
