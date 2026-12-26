/**
 * The capability explorer — manual mode's UI.
 *
 * Browse what the registry advertises (per provider, plane-typed ports), pick a capability,
 * and compose a request from a form the *port schema* generated. The send button hands the
 * composed request up to the App, which compiles it with `manualScenario` and runs it
 * through the same `runConformance` a library scenario goes through — this component owns
 * no transport, no discovery and no log, which is exactly the point.
 *
 * The form's fields are not authored here. They come out of `fieldsFor`, one per declared
 * input port, and whether a field takes JSON or a KINP id comes out of the port's plane. A
 * hand-written form per capability would drift from the manifest the moment a provider
 * changed one — and the operator would find out by sending the wrong thing.
 */
import type { JsonObject } from '@agora/schemas';
import { useMemo, useState } from 'react';

import {
  fieldsFor,
  type CataloguedCapability,
  type CataloguedProvider,
  type PortField,
  type ManualVerb,
} from './catalogue.ts';
import type { Draft } from './examples.ts';
import {
  ManualRequestError,
  portValuesFrom,
  type ManualRequest,
} from './request.ts';

export interface ExplorerProps {
  providers: readonly CataloguedProvider[];
  /** True while a request is in flight — the console runs one exchange at a time. */
  busy: boolean;
  /** Why a provider is missing, when one is (from the same discovery a run uses). */
  problems?: readonly string[];
  onSend: (request: ManualRequest) => void;
  /** What the form starts from. Another one is another form, so it comes with a new `key`. */
  draft?: Draft | undefined;
}

export function Explorer({ providers, busy, problems = [], onSend, draft }: ExplorerProps) {
  const [identity, setIdentity] = useState(draft?.provider);
  const provider = providers.find((entry) => entry.identity === identity) ?? providers[0];
  const [verb, setVerb] = useState<ManualVerb>('invoke');
  // By position: two versions of one capability share a name (KCB §7.1).
  const [chosen, setChosen] = useState(draft?.capability ?? 0);
  const capability =
    provider?.capabilities[chosen] ?? provider?.capabilities[0];
  const position = capability === undefined ? 0 : (provider?.capabilities.indexOf(capability) ?? 0);
  const fields = useMemo(() => (capability === undefined ? [] : fieldsFor(capability)), [capability]);
  const [texts, setTexts] = useState<string[]>(draft?.texts ?? []);
  const [budget, setBudget] = useState(draft?.budget ?? '');
  const [asset, setAsset] = useState('');
  const [entityId, setEntityId] = useState('');
  const [problem, setProblem] = useState<string>();

  // A new capability is a new form. Carrying the old text over would post one capability's
  // payload into another's ports, which the port types would not necessarily catch.
  const choose = (position: number): void => {
    setChosen(position);
    setTexts([]);
  };

  // `resolve` is the console's own verb; every other one needs a provider that serves it.
  const verbs: ManualVerb[] = [...(provider?.verbs ?? []), 'resolve'];
  const offered: ManualVerb = verbs.includes(verb) ? verb : (verbs[0] ?? 'resolve');

  const send = (): void => {
    try {
      setProblem(undefined);
      onSend(compose());
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  const compose = (): ManualRequest => {
    if (offered === 'resolve') {
      if (entityId.trim() === '') throw new ManualRequestError('a resolve needs an id to resolve');
      return { verb: 'resolve', ref: { id: entityId.trim() } };
    }
    if (provider === undefined) throw new ManualRequestError('nothing was discovered to dial');
    if (offered === 'fetch') {
      if (asset.trim() === '') throw new ManualRequestError('a fetch needs an asset id');
      return {
        verb: 'fetch',
        participant: provider.identity,
        standin: provider.standin,
        asset: asset.trim(),
      };
    }
    if (capability === undefined) {
      throw new ManualRequestError(`${provider.identity} declares no capability to invoke`);
    }
    const ceiling = budget.trim();
    if (ceiling !== '' && !Number.isFinite(Number(ceiling))) {
      throw new ManualRequestError(`the ceiling ${ceiling} is not a number of budget units`);
    }
    return {
      verb: 'invoke',
      participant: provider.identity,
      standin: provider.standin,
      capability: capability.name,
      inputs: portValuesFrom(fields, texts),
      ...(provider.capabilities.filter((entry) => entry.name === capability.name).length > 1
        ? { options: selectorFor(capability) }
        : {}),
      ...(ceiling === '' ? {} : { budgetUnits: Number(ceiling) }),
    };
  };

  return (
    <section aria-label="capability explorer" className="studio-panel composer">
      <div className="studio-panel-head">
        <h2>Compose a request</h2>
      </div>

      {problems.map((entry) => (
        <p role="alert" className="trouble" key={entry}>
          {entry}
        </p>
      ))}

      {providers.length === 0 ? (
        <p role="status" className="studio-none">
          Looking for providers…
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <label className="field">
            <span>Provider</span>
            <select
              value={provider?.identity ?? ''}
              onChange={(event) => {
                setIdentity(event.target.value);
                choose(0);
              }}
            >
              {providers.map((entry) => (
                <option key={entry.identity} value={entry.identity}>
                  {entry.identity}
                  {entry.standin === undefined ? '' : ' (stand-in)'}
                </option>
              ))}
            </select>
          </label>
          <div className="pair">
            <label className="field">
              <span>Verb</span>
              <select
                value={offered}
                onChange={(event) => {
                  setVerb(event.target.value as ManualVerb);
                }}
              >
                {verbs.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </label>

            {offered === 'invoke' && (
              <label className="field">
                <span>Capability</span>
                <select
                  value={position}
                  onChange={(event) => {
                    choose(Number(event.target.value));
                  }}
                >
                  {provider?.capabilities.map((entry, index) => (
                    <option key={index} value={index}>
                      {[entry.name, entry.version].filter(Boolean).join(' ')}
                      {entry.deprecated ? ' (deprecated)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {provider !== undefined && (
            <Facts provider={provider} capability={offered === 'invoke' ? capability : undefined} />
          )}

          {offered === 'invoke' && capability !== undefined && (
            <>
              {fields.map((field, index) => (
                <label key={`${field.label}-${index}`} className="field">
                  <span>
                    Input {index + 1} <small>{field.label}, {field.entry === 'ref' ? 'by id' : 'as JSON'}</small>
                  </span>
                  <textarea
                    aria-label={`input ${index + 1} · ${field.label}`}
                    placeholder={field.placeholder}
                    rows={field.entry === 'ref' ? 1 : 4}
                    spellCheck={false}
                    aria-invalid={isBroken(field, texts[index]) || undefined}
                    value={texts[index] ?? ''}
                    onChange={(event) => {
                      setTexts((current) =>
                        fields.map((_, at) => (at === index ? event.target.value : (current[at] ?? ''))),
                      );
                    }}
                  />
                  {isBroken(field, texts[index]) && <small className="broken">Not valid JSON yet</small>}
                </label>
              ))}
            </>
          )}

          {offered === 'fetch' && (
            <label className="field">
              <span>
                Asset <small>the id of the one to fetch</small>
              </span>
              <input
                aria-label="asset id"
                value={asset}
                onChange={(event) => {
                  setAsset(event.target.value);
                }}
              />
            </label>
          )}

          {offered === 'resolve' && (
            <label className="field">
              <span>
                Entity <small>the id to resolve</small>
              </span>
              <input
                aria-label="entity id"
                value={entityId}
                onChange={(event) => {
                  setEntityId(event.target.value);
                }}
              />
            </label>
          )}

          {problem !== undefined && (
            <p role="alert" className="trouble">
              {problem}
            </p>
          )}

          <div className="send-bar">
            {offered === 'invoke' && capability !== undefined && (
              <label>
                <span>
                  Spend at most <small>budget units</small>
                </span>
                <input
                  aria-label="ceiling · budget units"
                  inputMode="decimal"
                  placeholder="no limit"
                  value={budget}
                  onChange={(event) => {
                    setBudget(event.target.value);
                  }}
                />
              </label>
            )}
            <button type="submit" className="send" disabled={busy}>
              Send
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

/** The step options that tell `Link.capability` which of several same-named entries is meant. */
function selectorFor(entry: CataloguedCapability): JsonObject {
  return {
    tool: entry.tool ?? entry.name,
    // An entry with no version reads as 0.0.0 (KCB §7.1).
    capability_version: entry.version ?? '0.0.0',
  };
}

function isBroken(field: PortField, text = ''): boolean {
  if (field.entry === 'ref' || text.trim() === '') return false;
  try {
    JSON.parse(text);
    return false;
  } catch {
    return true;
  }
}

/** What its manifest says about the call being composed, and everything else it says folded away. */
function Facts({
  provider,
  capability,
}: {
  provider: CataloguedProvider;
  capability: CataloguedCapability | undefined;
}) {
  const { grantsRequired, endpoints, standin } = provider;
  // KCB §2 `auth` names a verb and what it is used on, and may name neither.
  const forThis = grantsRequired.filter((grant) => grant === `invoke:${capability?.name}`);
  const grants = forThis.length > 0 ? forThis : grantsRequired;
  const addresses = Object.entries(endpoints);
  return (
    <div className="about" aria-label="what it publishes" role="group">
      <dl className="facts">
        {standin !== undefined && (
          <>
            <dt>Stand-in</dt>
            <dd>This peer cannot be dialed. A recording answers for it.</dd>
          </>
        )}
        {capability !== undefined && (
          <>
            <dt>Dials</dt>
            <dd data-testid="capability-endpoint">{capability.endpoint ?? 'no address published'}</dd>
            <dt>Planes</dt>
            <dd>{capability.planes.join(', ') || 'none declared'}</dd>
            <dt>Expected cost</dt>
            <dd data-testid="capability-cost">
              {capability.unpriced
                ? 'unpriced, which is not the same as free'
                : `${capability.estUnits ?? 0} budget units${
                    capability.tier === undefined ? '' : ` at tier ${capability.tier}`
                  }${capability.basis === undefined ? '' : ` (${capability.basis})`}`}
            </dd>
          </>
        )}
        <dt>Grant needed</dt>
        <dd data-testid="grants-required">{grants.length === 0 ? 'none stated' : grants.join(', ')}</dd>
      </dl>
      {addresses.length > 1 && (
        <details>
          <summary>All {addresses.length} addresses</summary>
          <ul>
            {addresses.map(([name, url]) => (
              <li key={name}>
                {name} <code>{url}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
