import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createHttpServer } from 'node:http';
import express from 'express';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { createVercelApp } from '../api/index.mjs';
import catalog from '../server/catalog.json' with { type: 'json' };

const root = fileURLToPath(new URL('../', import.meta.url));
const temporary = await mkdtemp(path.join(tmpdir(), 'turbo-focus-recovery-'));
const app = express();
const server = createHttpServer(app);
const vite = await createServer({ root, configFile: false, cacheDir: path.join(temporary, 'vite'), plugins: [react()], server: { middlewareMode: true, hmr: { server, overlay: false } } });
const api = createVercelApp({ blobToken: '', adminKey: '' });
app.use((request, response, next) => request.path.startsWith('/api/') ? api(request, response, next) : next());
app.use(vite.middlewares);
server.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const executablePath = process.env.CHROMIUM_PATH || (existsSync(edge) ? edge : existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const errors = [];
let browser;

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function fixture(initial = 'error', width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await context.addInitScript(() => localStorage.setItem('turbo-universe-winter', JSON.stringify({ display: 'off', snow: true })));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  let current = { outcome: initial, started: null, release: null };
  await context.route('**/api/projects', async route => {
    const response = current;
    response.started?.resolve();
    if (response.release) await response.release.promise;
    try {
      await route.fulfill(response.outcome === 'error'
        ? { status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Isolated recovery fixture' }) }
        : { status: 200, contentType: 'application/json', body: JSON.stringify({ projects: response.outcome === 'empty' ? [] : catalog }) });
    } catch { /* Closing a failed fixture can abort an outstanding request. */ }
  });
  await page.goto(`${origin}/#collection`);
  if (initial === 'error') await page.getByRole('heading', { name: 'We lost the signal.', exact: true }).waitFor();
  else if (initial === 'empty') await page.locator('.catalog-empty').waitFor();
  else await page.locator('.project-grid').getByRole('button', { name: 'View TurboChat', exact: true }).waitFor();
  return {
    page, context,
    respond(outcome) { current = { outcome, started: null, release: null }; },
    hold(outcome) {
      const started = deferred(), release = deferred();
      current = { outcome, started, release };
      return {
        started: started.promise,
        async finish() {
          const response = page.waitForResponse(response => new URL(response.url()).pathname === '/api/projects');
          release.resolve();
          await (await response).finished();
          // Settle the response's React render before checking the retained focus.
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        },
        release: () => release.resolve(),
      };
    },
  };
}

async function navigate(page, name) {
  const destination = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true });
  if (!(await destination.isVisible())) await page.getByRole('button', { name: 'Toggle navigation', exact: true }).click();
  await destination.click();
}

async function focused(locator, message) {
  assert.equal(await locator.evaluate(element => element === document.activeElement), true, message);
}

async function retryCollection(initial, outcome, width) {
  const test = await fixture(initial, width);
  const { page } = test;
  const held = test.hold(outcome);
  try {
    const retry = initial === 'empty'
      ? page.locator('.catalog-empty').getByRole('button', { name: 'Check for worlds', exact: true })
      : page.locator('.projects-section .empty-state').getByRole('button', { name: 'Try again', exact: true });
    await retry.focus();
    await page.keyboard.press('Enter');
    await held.started;
    const destination = page.getByRole('group', { name: 'Filter projects' }).getByRole('button', { name: /^All worlds/ });
    await page.getByLabel('Loading projects', { exact: true }).waitFor();
    await focused(destination, `${initial} retry retains focus on All worlds while waiting`);
    await held.finish();
    if (outcome === 'error') await page.getByRole('heading', { name: 'We lost the signal.', exact: true }).waitFor();
    else await page.locator('.project-grid').getByRole('button', { name: 'View TurboChat', exact: true }).waitFor();
    await focused(destination, `${initial} retry retains focus after ${outcome}`);
  } finally { held.release(); await test.context.close(); }
}

async function retryShowcase(initial, outcome, width) {
  const test = await fixture(initial, width);
  const { page } = test;
  await navigate(page, 'The universe');
  const showcase = page.locator('.universe-showcase');
  const held = test.hold(outcome);
  try {
    await showcase.getByRole('button', { name: initial === 'empty' ? 'Check for worlds' : 'Try again', exact: true }).focus();
    await page.keyboard.press('Enter');
    await held.started;
    const destination = showcase.getByRole('button', { name: 'Explore the collection', exact: true });
    await page.getByLabel('Loading featured worlds', { exact: true }).waitFor();
    await focused(destination, `Showcase ${initial} retry retains nearby browse focus while waiting`);
    await held.finish();
    if (outcome === 'error') await showcase.getByRole('button', { name: 'Try again', exact: true }).waitFor();
    else await showcase.getByRole('button', { name: 'Preview TurboChat', exact: true }).waitFor();
    await focused(destination, `Showcase ${initial} retry retains focus after ${outcome}`);
  } finally { held.release(); await test.context.close(); }
}

async function retryRefresh(outcome, view = 'collection') {
  const test = await fixture('success');
  const { page } = test;
  if (view !== 'collection') await navigate(page, view === 'story' ? 'The story' : 'The universe');
  test.respond('error');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  const retry = page.getByRole('button', { name: 'Retry refresh', exact: true });
  await retry.waitFor();
  const held = test.hold(outcome);
  try {
    await retry.focus();
    await page.keyboard.press('Enter');
    await held.started;
    const destination = page.locator('#main-content');
    await focused(destination, `Refresh retry keeps nearby main focus during loading in ${view}`);
    await held.finish();
    if (outcome === 'error') await retry.waitFor();
    await focused(destination, `Refresh retry keeps focus after ${outcome} in ${view}`);
  } finally { held.release(); await test.context.close(); }
}

try {
  browser = await chromium.launch({ executablePath, headless: true });
  for (const width of [1440, 390]) {
    for (const initial of ['error', 'empty']) {
      for (const outcome of ['success', 'error']) {
        await retryCollection(initial, outcome, width);
        await retryShowcase(initial, outcome, width);
      }
    }
    const restore = await fixture('success', width);
    await restore.page.getByRole('button', { name: 'Show Christmas', exact: true }).focus();
    await restore.page.keyboard.press('Enter');
    await restore.page.getByRole('button', { name: 'Show Christmas', exact: true }).waitFor({ state: 'hidden' });
    await restore.page.getByRole('complementary', { name: 'Winter decorations', exact: true }).waitFor();
    await focused(restore.page.getByRole('button', { name: 'Appearance options', exact: true }), 'Restoring Christmas keeps focus on Appearance options');
    await restore.context.close();
    console.log(`PASS ${width}px collection/showcase retry loading, success, failure, empty recovery, and Christmas restoration`);
  }
  for (const outcome of ['success', 'error']) {
    await retryRefresh(outcome);
    await retryRefresh(outcome, 'story');
    await retryRefresh(outcome, 'universe');
  }
  console.log('PASS stale refresh focus in collection, story, and home');
  const moved = await fixture();
  const held = moved.hold('success');
  try {
    await moved.page.getByRole('button', { name: 'Try again', exact: true }).focus();
    await moved.page.keyboard.press('Enter');
    await held.started;
    const search = moved.page.getByRole('searchbox', { name: 'Search projects', exact: true });
    await search.fill('TurboChat');
    await held.finish();
    await focused(search, 'Finishing a delayed retry cannot steal newer search focus');
    assert.equal(await search.inputValue(), 'TurboChat');
  } finally { held.release(); await moved.context.close(); }
  console.log('PASS delayed retry respects newer search focus');
  assert.deepEqual(errors, [], 'Focus recovery creates no browser runtime errors');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await vite.close();
  const cleanupTarget = path.resolve(temporary);
  if (path.dirname(cleanupTarget) !== path.resolve(tmpdir()) || !path.basename(cleanupTarget).startsWith('turbo-focus-recovery-')) throw new Error('Unexpected fixture cleanup directory');
  await rm(cleanupTarget, { recursive: true, force: true });
}
