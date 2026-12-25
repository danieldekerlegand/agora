import { useSyncExternalStore } from 'react';

/** Matches the width in App.css where a list and what is picked in it stop sitting side by side. */
const QUERY = '(max-width: 60rem)';

function subscribe(changed: () => void): () => void {
  const query = globalThis.matchMedia?.(QUERY);
  query?.addEventListener('change', changed);
  return () => query?.removeEventListener('change', changed);
}

/** True where there is one column, so that what is picked opens under what was tapped. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, () => globalThis.matchMedia?.(QUERY).matches ?? false);
}
