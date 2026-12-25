#!/usr/bin/env node
/**
 * Opens each UI in a real browser, from the dev server and from a production build.
 *
 * The UI tests run in jsdom under Node, where a page that imports `node:fs` works. In a browser it
 * is blank. So this fails when a Node module reaches a page, when a page throws, or when it does
 * not get as far as `works` below.
 *
 * Needs Chrome or Chromium: the one `CHROME_PATH` names, or an installed one. Without it the
 * builds still run and the browser half is skipped out loud.
 */
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';
import { build, createServer, preview } from 'vite';

const PAGES = [
  {
    name: 'console',
    /** All three panels open, and a scenario replays to a verdict. */
    works: async (page) => {
      const panel = (name) => page.getByRole('navigation', { name: 'console mode' }).getByRole('button', { name }).click();
      await panel('Monitor');
      await page.getByRole('region', { name: 'fabric monitor' }).waitFor();
      await panel('Explorer');
      await page.getByRole('region', { name: 'capability explorer' }).waitFor();
      await panel('Scenarios');
      await page.getByRole('listitem').filter({ hasText: 'kcs:multi-authority' }).getByRole('button').first().click();
      const rows = page.getByRole('list', { name: 'assertions' }).getByRole('listitem');
      await rows.first().waitFor();
      const verdicts = await rows.evaluateAll((all) => all.map((row) => row.className));
      const failed = verdicts.filter((verdict) => verdict !== 'pass').length;
      if (failed > 0) throw new Error(`${failed} of ${verdicts.length} assertions did not pass`);
    },
  },
  {
    name: 'studio',
    /** With no config it is empty, and says so. */
    works: (page) => page.getByText('0 participants · 0 connections').waitFor(),
  },
  {
    name: 'studio-demo',
    dir: 'examples/studio-demo',
    /** Populated on arrival: marked as sample data, peers up, and a message that opens. */
    works: async (page) => {
      await page.getByRole('note').filter({ hasText: 'Sample data.' }).waitFor();
      await page.getByRole('region', { name: 'message flow' }).getByRole('button').first().click();
      await page.getByRole('complementary', { name: 'message payload inspector' }).waitFor();
      // It opens with 20; more means they keep coming.
      const tiles = page.getByRole('region', { name: 'at a glance' });
      await tiles.filter({ hasText: /Messages(2[1-9]|[3-6]\d)/ }).waitFor();
      await page.getByRole('navigation').getByRole('link', { name: 'Connections' }).click();
      const health = page.getByRole('list', { name: 'connection health' });
      await health.getByText('up', { exact: true }).first().waitFor();
    },
  },
];

const CHROME =
  process.env.CHROME_PATH ||
  [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync);

/** Vite swaps a Node module for an empty stand-in; name who imported it instead. */
const noNodeModules = {
  name: 'no-node-modules',
  enforce: 'pre',
  resolveId(source, importer) {
    if (isBuiltin(source)) throw new Error(`${importer} imports ${source}, which no browser has`);
  },
};

async function open(browser, { name, works }, server, url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(20_000);
  const thrown = [];
  page.on('pageerror', (error) => thrown.push(error.message));
  // Nothing beyond the page itself is reachable, so a participant running here changes nothing.
  const { origin } = new URL(url);
  await page.route(
    (target) => target.origin !== origin,
    (route) => route.abort(),
  );
  try {
    await page.goto(url);
    await works(page);
  } catch (error) {
    thrown.push(error.message);
  } finally {
    await page.close();
  }
  if (thrown.length > 0) throw new Error(`${name} (${server}): ${thrown.join('\n')}`);
  console.log(`pages: ${name} works from the ${server}`);
}

async function check(browser, entry) {
  const root = fileURLToPath(new URL(`../${entry.dir ?? entry.name}`, import.meta.url));
  const outDir = mkdtempSync(join(tmpdir(), `agora-${entry.name}-`));
  const shared = { root, logLevel: 'error', build: { outDir, emptyOutDir: true } };
  try {
    await build({ ...shared, plugins: [noNodeModules] });
    console.log(`pages: ${entry.name} builds with no Node module in it`);
    if (!browser) return;

    const built = await preview({ ...shared, preview: { port: 0, host: '127.0.0.1' } });
    try {
      await open(browser, entry, 'production build', built.resolvedUrls.local[0]);
    } finally {
      await built.close();
    }
    // Its own cache, so a dev server somebody has running keeps its one.
    const cacheDir = join(outDir, '.vite');
    const dev = await createServer({ ...shared, cacheDir, server: { port: 0, host: '127.0.0.1' } });
    try {
      await dev.listen();
      await open(browser, entry, 'dev server', dev.resolvedUrls.local[0]);
    } finally {
      await dev.close();
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

const browser = CHROME ? await chromium.launch({ executablePath: CHROME }) : undefined;
if (!browser) console.log('pages: SKIPPED — no Chrome found, so no page was opened (set CHROME_PATH)');
const results = await Promise.allSettled(PAGES.map((entry) => check(browser, entry)));
await browser?.close();
for (const { reason } of results) if (reason) console.error(`pages: FAILED — ${reason.message}`);
process.exitCode = results.some(({ status }) => status === 'rejected') ? 1 : 0;
