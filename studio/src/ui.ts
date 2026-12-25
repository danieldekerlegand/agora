/**
 * The parts of Studio's look that are not about Studio: how a page here is themed, and how it
 * writes an identity, a document and a time. The console wears the same ones (`ui.css` with it),
 * so the two pages read as one set of tools and are restyled in one place.
 */
export { CopyButton } from './CopyButton.tsx';
export { clockTime, counted, exactTime, took } from './format.ts';
export { Identity } from './Identity.tsx';
export { Json } from './Json.tsx';
export { ThemeSwitch } from './ThemeSwitch.tsx';
