/** Everything the console wrote down during a run: the evidence every verdict above it rests on. */
import { exactTime, Identity } from '@agora/studio/ui';
import type { JsonObject } from '@agora/schemas';

import type { Observation } from '../kcs/log.ts';
import { phrase } from './read.ts';

const WAYS: Record<Observation['direction'], string> = {
  request: 'sent',
  response: 'received',
  frame: 'noted',
};

/** What an entry says, as name and value. A value nobody stated is left out. */
export function Detail({ detail }: { detail: JsonObject }) {
  const said = Object.entries(detail).filter(([, value]) => value !== null && value !== undefined);
  return (
    <dl className="said">
      {said.map(([name, value]) => (
        <div key={name}>
          <dt>{name.replaceAll('_', ' ')}</dt>
          <dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Way({ of }: { of: Observation['direction'] }) {
  return <span className={`way is-${of}`}>{WAYS[of]}</span>;
}

export function Log({
  entries,
  onStep,
}: {
  entries: readonly Observation[];
  /** Opens the step an entry belongs to, where there is somewhere to open it. */
  onStep?: ((id: string) => void) | undefined;
}) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="everything recorded">
      <table aria-label="observation timeline" className="log">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Time</th>
            <th scope="col">Step</th>
            <th scope="col">Participant</th>
            <th scope="col">Plane</th>
            <th scope="col">What was recorded</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.seq} data-testid={`observation-${entry.seq}`}>
              <td className="studio-number">{entry.seq}</td>
              <td className="studio-number">
                <time dateTime={entry.at} title={entry.at}>
                  {exactTime(entry.at)}
                </time>
              </td>
              <td>
                {onStep === undefined || entry.step === 'discovery' ? (
                  phrase(entry.step)
                ) : (
                  <button type="button" className="studio-link" onClick={() => onStep(entry.step)}>
                    {phrase(entry.step)}
                  </button>
                )}
              </td>
              <td>
                <Identity>{entry.participant}</Identity>
              </td>
              <td>{entry.plane ?? '–'}</td>
              <td>
                <Way of={entry.direction} />
                <Detail detail={entry.detail} />
                <p className="ids">
                  {entry.entities.map((id) => (
                    <code key={id}>{id}</code>
                  ))}
                </p>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
