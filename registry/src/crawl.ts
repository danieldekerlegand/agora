/**
 * Pull population (KCB §3): the registry crawls a provider's A2A AgentCard and reads the KCB
 * extension off it. KCB 0.5.0 removed the standalone manifest file (§2.2), so there is no second
 * address to try.
 *
 * The crawl is one HTTP GET of `/.well-known/agent-card.json`. This is the only place the
 * registry makes an outbound call, and it fetches a *card* — never a payload on someone's behalf
 * (ADR-0001 decision 3).
 *
 * `fetch` is a parameter with a global default so the gate never touches the network and
 * the console can supply its own instrumented fetch.
 */
import { ManifestError, parseManifest, type CapabilityManifest } from '@agora/schemas';

import type { CapabilityRegistry, Registration } from './registry.ts';

/** Where a provider publishes the AgentCard its KCB manifest rides on (KCB §2). */
export const AGENT_CARD_PATH = '/.well-known/agent-card.json';

/** KINP identity of the provider-router (`agora_provider_router.ROUTER_IDENTITY`). */
export const PROVIDER_ROUTER_IDENTITY = 'agora:agent:provider-router';

/** The router's own default bind address (`manifest.DEFAULT_BASE_URL` on the Python side). */
export const PROVIDER_ROUTER_BASE_URL = 'http://127.0.0.1:8000';

/** KINP identity of the general finetune trainer (`agora_trainer.TRAINER_IDENTITY`). */
export const TRAINER_IDENTITY = 'agora:agent:trainer';

/** The trainer's own default bind address (`config.DEFAULT_BASE_URL` on the Python side) —
 * one port above the router's, because it is a distinct service (ADR-0001 decision 1). */
export const TRAINER_BASE_URL = 'http://127.0.0.1:8001';

/** The slice of `fetch` a crawl needs — structural, so a test can pass three lines. */
export type ManifestFetch = (
  url: string,
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export interface CrawlOptions {
  fetch?: ManifestFetch;
}

/** The provider's card could not be fetched, or carries no manifest this build can index. */
export class CrawlError extends Error {
  readonly url: string;

  constructor(message: string, url: string) {
    super(message);
    this.name = 'CrawlError';
    this.url = url;
  }
}

export function agentCardUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${AGENT_CARD_PATH}`;
}

/**
 * Crawl one provider's AgentCard and index the manifest it carries.
 *
 * The provider is authoritative about itself (§3): nothing is added to the manifest but the
 * identity and addresses §2 leaves on the card around it.
 */
export async function registerFromWellKnown(
  registry: CapabilityRegistry,
  baseUrl: string,
  options: CrawlOptions = {},
): Promise<Registration> {
  return registry.register(await crawl(baseUrl, options), { source: 'pull' });
}

/** Index the provider-router, refusing any other provider found at its address. */
export function registerProviderRouter(
  registry: CapabilityRegistry,
  baseUrl: string = PROVIDER_ROUTER_BASE_URL,
  options: CrawlOptions = {},
): Promise<Registration> {
  return registerExpected(registry, PROVIDER_ROUTER_IDENTITY, baseUrl, options);
}

/**
 * Index the general finetune trainer — agora's KFT `finetune` provider, a **distinct** leaf
 * capability from the provider-router (ADR-0001 decision 1).
 */
export function registerTrainer(
  registry: CapabilityRegistry,
  baseUrl: string = TRAINER_BASE_URL,
  options: CrawlOptions = {},
): Promise<Registration> {
  return registerExpected(registry, TRAINER_IDENTITY, baseUrl, options);
}

/**
 * Crawl an address that should be one particular provider. The identity is checked *before*
 * anything is indexed: a wrong answer must neither enter the index nor displace the entry that
 * provider already has there.
 */
export async function registerExpected(
  registry: CapabilityRegistry,
  identity: string,
  baseUrl: string,
  options: CrawlOptions = {},
): Promise<Registration> {
  const manifest = await crawl(baseUrl, options);
  if (manifest.identity !== identity) {
    throw new CrawlError(
      `expected ${identity} at this address, got ${manifest.identity}`,
      agentCardUrl(baseUrl),
    );
  }
  return registry.register(manifest, { source: 'pull' });
}

async function crawl(baseUrl: string, options: CrawlOptions): Promise<CapabilityManifest> {
  const url = agentCardUrl(baseUrl);
  const get = options.fetch ?? (globalThis as { fetch?: ManifestFetch }).fetch;
  if (get === undefined) throw new CrawlError('no fetch implementation available', url);
  let card: unknown;
  try {
    const response = await get(url);
    if (!response.ok) throw new CrawlError(`agent card fetch failed with ${response.status}`, url);
    card = await response.json();
  } catch (error) {
    if (error instanceof CrawlError) throw error;
    throw new CrawlError(`agent card fetch failed: ${reason(error)}`, url);
  }
  try {
    return parseManifest(card);
  } catch (error) {
    // The card is the provider's document, so this is not the caller's `ManifestError`.
    if (error instanceof ManifestError) throw new CrawlError(error.message, url);
    throw error;
  }
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
