/**
 * The whole registry under Node: the index and discovery verbs in `core.ts`, plus the parts that
 * need Node — the HTTP service, its launcher and the file store. A browser page imports
 * `@agora/registry/core` instead.
 */
export * from './core.ts';
export {
  createFileStore,
  createMemoryStore,
  type ManifestStore,
} from './store.ts';
export {
  createRegistryServer,
  type RegistryServerOptions,
  type RegistryService,
  type ServiceAddress,
} from './server.ts';
export {
  DEFAULT_REGISTRY_HOST,
  DEFAULT_REGISTRY_PORT,
  registryLaunchFromEnv,
  startRegistry,
  type RegistryEnv,
  type RegistryLaunch,
  type StartedRegistry,
} from './main.ts';
