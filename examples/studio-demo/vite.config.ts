import react from '@vitejs/plugin-react';
// `vitest/config` (not `vite`) so the `test` block below is typed.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative, so the built page works from any path it is hosted under.
  base: './',
  plugins: [react()],
  test: { environment: 'jsdom', globals: false },
});
