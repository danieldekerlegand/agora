/**
 * A run on one screen: a line for each participant, a column for each thing the console did, and
 * a square for each check underneath. Picking a check lights the steps whose traffic it rests on,
 * which is the question a reader of a verdict has and a list of them cannot answer.
 */
import type { KeyboardEvent } from 'react';

import { counted, Identity } from '@agora/studio/ui';

import type { AssertionOutcome, ParticipantOutcome } from '../kcs/outcome.ts';
import { CONSOLE, outcomeOf, phrase, standingOf, type Act } from './read.ts';

export interface RunMapProps {
  acts: readonly Act[];
  checks: readonly AssertionOutcome[];
  participants: readonly ParticipantOutcome[];
  /** The step or check that is open, by id. */
  picked: string | undefined;
  onPick: (id: string) => void;
  /** How many checks will be judged, while the run is still going. */
  toJudge?: number | undefined;
}

const NAMED = 5;

/** As many as can each have their number over them. Past that, every fifth does. */
const EVERY = 26;

/** One stop for the whole row under Tab, and the arrows move along it. */
function alongTheRow(event: KeyboardEvent<HTMLElement>): void {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (by === undefined) return;
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const next = buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + by];
  if (next === undefined) return;
  event.preventDefault();
  next.focus();
  next.click();
}

export function RunMap({ acts, checks, participants, picked, onPick, toJudge }: RunMapProps) {
  const check = checks.find((each) => each.id === picked);
  const support = new Set(check?.support.map((entry) => entry.step));
  const lit = acts.filter(({ step }) => support.has(step.id)).length;
  // A check on nothing recorded, or on all of it, picks nothing out.
  const under = lit > 0 && lit < acts.length ? support : undefined;
  const lanes = [
    ...(acts.some((act) => act.who === CONSOLE) ? [{ identity: CONSOLE, stubbed: false }] : []),
    ...participants,
  ];
  // A short run has the room to say what each step was, right where it is drawn.
  const named = acts.length <= NAMED;
  const stop = (id: string, index: number, all: readonly { id: string }[]): number =>
    (all.some((each) => each.id === picked) ? id === picked : index === 0) ? 0 : -1;

  return (
    <section className="studio-panel run-map" aria-label="run map">
      <div className="studio-panel-head">
        <h2>{toJudge === undefined ? 'Who was asked, in order' : 'Who will be asked, in order'}</h2>
        <ul className="legend">
          {acts.some(({ step }) => standingOf(step) === 'pass') && (
            <li><i className="dot is-pass" /> answered</li>
          )}
          {acts.some(({ step }) => standingOf(step) === 'refused') && (
            <li><i className="dot is-refused" /> refused, as it should</li>
          )}
          {acts.some(({ step }) => standingOf(step) === 'fail') && (
            <li><i className="dot is-fail" /> failed</li>
          )}
          {acts.some(({ step }) => standingOf(step) === 'skipped') && (
            <li><i className="dot is-skipped" /> {toJudge === undefined ? 'not asked' : 'to come'}</li>
          )}
          {under !== undefined && (
            <li><i className="dot aside" /> not used by this check</li>
          )}
        </ul>
      </div>
      <div className={named ? 'lanes named' : 'lanes numbered'}>
        <ul className="lane-names" aria-label="participants on the map">
          {lanes.map(({ identity }) => (
            <li key={identity}>
              {identity === CONSOLE ? 'this console' : <Identity>{identity}</Identity>}
            </li>
          ))}
        </ul>
        <div
          className={under === undefined ? 'columns' : 'columns narrowed'}
          role="group"
          aria-label="steps"
          onKeyDown={alongTheRow}
        >
          {acts.map(({ step, number, who }, index) => (
            <button
              key={step.id}
              type="button"
              tabIndex={stop(step.id, index, acts.map((act) => act.step))}
              aria-pressed={step.id === picked}
              aria-label={`${number}. ${phrase(step.id)}, ${outcomeOf(step)}`}
              title={`${number}. ${phrase(step.id)}`}
              className={under?.has(step.id) ? 'column lit' : 'column'}
              onClick={() => onPick(step.id)}
            >
              {named && (
                <b>
                  {number}. {phrase(step.id)}
                </b>
              )}
              {!named && (
                <small>{acts.length <= EVERY || number === 1 || number % 5 === 0 ? number : ''}</small>
              )}
              {lanes.map(({ identity }) => (
                <span key={identity}>
                  {identity === who && <i className={`dot is-${standingOf(step)}`} />}
                </span>
              ))}
            </button>
          ))}
        </div>
      </div>
      {toJudge !== undefined && (
        <div className="strip">
          <p>{counted(toJudge, 'check')} to judge</p>
          <div className="squares" aria-hidden="true">
            {Array.from({ length: toJudge }, (_, index) => (
              <i key={index} className="square is-waiting" />
            ))}
          </div>
        </div>
      )}
      {checks.length > 0 && (
        <div className="strip">
          <p>{counted(checks.length, 'check')}</p>
          <div className="squares" role="group" aria-label="checks" onKeyDown={alongTheRow}>
            {checks.map((each, index) => (
              <button
                key={each.id}
                type="button"
                tabIndex={stop(each.id, index, checks)}
                aria-pressed={each.id === picked}
                aria-label={`${phrase(each.id)}, ${each.ok ? 'held' : 'did not hold'}`}
                title={phrase(each.id)}
                className={each.ok ? 'square is-pass' : 'square is-fail'}
                onClick={() => onPick(each.id)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
