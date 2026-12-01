import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { createVercelApp } from '../api/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const temporaryParent = path.resolve(tmpdir());
const temporary = await mkdtemp(path.join(temporaryParent, 'turbo-project-delete-focus-'));
const vite = await createServer({ root, configFile: false, cacheDir: path.join(temporary, 'vite'), plugins: [react()], server: { middlewareMode: true, hmr: false } });
const ownerKey = randomUUID();
const seed = () => ({ id: 'delete-focus-fixture', title: 'Deletion focus fixture', type: 'website', url: 'https://example.invalid/delete-focus', description: 'An isolated keyboard deletion fixture.', category: 'Tools', year: 2026, featured: false, createdAt: '2026-11-30T00:00:00.000Z' });
let rows = [], removals = 0, assetWrites = 0, posts = 0;
const store = {
  list: async () => rows,
  remove: async id => { removals += 1; const row = rows.find(project => project.id === id); rows = rows.filter(project => project.id !== id); console.log(`LOCAL DELETE ${id}: rows=${rows.length}, removals=${removals}`); return row; },
  add: async () => { throw new Error('This fixture never adds projects.'); },
  uploadAsset: async () => { assetWrites += 1; throw new Error('This fixture never uploads assets.'); },
  deleteAsset: async () => { throw new Error('The fixture contains no uploaded assets.'); },
};
const api = createVercelApp({ blobToken: 'isolated-delete-focus-fixture', adminKey: ownerKey, store });
const app = express();
app.use((request, response, next) => {
  if (request.method === 'POST') posts += 1;
  return request.path.startsWith('/api/') ? api(request, response, next) : next();
});
app.use(vite.middlewares);
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const executablePath = process.env.CHROMIUM_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(candidate => existsSync(candidate));
const externalRequests = [], errors = [], failures = [];
const observe = process.argv.includes('--observe');
let browser;

function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }
async function bounded(promise, name) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Fixture timed out: ${name}`)), 12000); })]); }
  finally { clearTimeout(timer); }
}
const settled = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const active = page => page.evaluate(() => ({ tag: document.activeElement?.tagName, label: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 80) }));
async function isFocused(locator, message) { assert.equal(await locator.evaluate(element => element === document.activeElement), true, message); }

async function fixture(width) {
  rows = [seed(), { ...seed(), id: 'surviving-fixture', title: 'Surviving fixture' }];
  removals = 0;
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    externalRequests.push(route.request().url());
    return route.abort();
  });
  await context.addInitScript(key => {
    sessionStorage.setItem('turbo-universe-owner-key', key);
    localStorage.setItem('turbo-universe-winter', JSON.stringify({ display: 'off', snow: false }));
  }, ownerKey);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/#collection`);
  await page.getByRole('button', { name: 'Add project', exact: true }).waitFor();
  const opener = page.locator('.project-grid').getByRole('button', { name: 'View Deletion focus fixture', exact: true });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Deletion focus fixture', exact: true });
  await dialog.waitFor();
  return { context, page, dialog, opener };
}

async function confirm(test) {
  await test.dialog.getByRole('button', { name: 'Remove project', exact: true }).focus();
  await test.page.keyboard.press('Enter');
  await test.dialog.locator('.delete-confirm').waitFor();
  await settled(test.page);
}

async function assertConfirmationFocus(test) {
  await test.dialog.getByRole('group', { name: 'Remove Deletion focus fixture from your universe?', exact: true }).waitFor();
  await isFocused(test.dialog.getByRole('button', { name: 'Cancel', exact: true }), `Confirmation focuses the safe Cancel default, observed ${JSON.stringify(await active(test.page))}`);
}

async function pendingDelete(test) {
  const received = deferred(), release = deferred();
  let response;
  await test.page.route(`${origin}/api/projects/${seed().id}`, async route => {
    received.resolve();
    await release.promise;
    try {
      if (response === 'success') await route.continue();
      else await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Isolated deletion failure' }) });
    } catch { /* A failing fixture may close its own pending request. */ }
  });
  await test.dialog.getByRole('button', { name: 'Remove', exact: true }).focus();
  await test.page.keyboard.press('Enter');
  try {
    await bounded(received.promise, 'local DELETE request');
    assert.equal(rows.length, 2, 'A held request cannot remove even the fake row yet');
    assert.equal(await test.dialog.getByRole('button', { name: 'Removing…', exact: true }).isDisabled(), true);
    assert.equal(await test.dialog.getByRole('button', { name: 'Cancel', exact: true }).isDisabled(), true);
    await isFocused(test.dialog.getByRole('button', { name: 'Close project', exact: true }), 'Pending deletion keeps focus on an enabled close control');
  } catch (error) { release.resolve(); throw error; }
  return {
    async finish(outcome) {
      response = outcome;
      const finished = test.page.waitForResponse(reply => new URL(reply.url()).pathname === `/api/projects/${seed().id}`);
      release.resolve();
      const reply = await bounded(finished, 'local DELETE response');
      assert.equal(reply.status(), outcome === 'success' ? 200 : 503);
      console.log(`DELETE RESPONSE ${outcome}: status=${reply.status()} rows=${rows.length} removals=${removals}`);
      // The app checks this status without consuming the DELETE body. Its
      // completed UI transition is the relevant completion signal here.
      await settled(test.page);
    },
    release: () => release.resolve(),
  };
}

async function survivingFocus(test, removed) {
  if (!removed) return isFocused(test.opener, 'Closing details restores the surviving original opener');
  assert.equal(await test.page.evaluate(() => {
    const element = document.activeElement;
    return element?.id === 'main-content' || (element instanceof HTMLElement && element.closest('#projects') !== null && element !== document.body);
  }), true, `A removed opener needs a surviving collection destination, observed ${JSON.stringify(await active(test.page))}`);
}

async function runCase(name, width, run) {
  console.log(`START ${width}px ${name}`);
  const test = await fixture(width);
  try { await run(test); console.log(`PASS ${width}px ${name}`); }
  catch (error) { failures.push(`${width}px ${name}: ${error.message}`); console.error(`FAIL ${failures.at(-1)}`); }
  finally { await test.context.close(); }
}

try {
  browser = await chromium.launch({ executablePath, headless: true });
  for (const width of [1440, 390]) {
    if (observe) {
      await runCase('observe confirmation and Cancel', width, async test => {
        await confirm(test);
        const confirmation = await active(test.page);
        await test.dialog.getByRole('button', { name: 'Cancel', exact: true }).focus();
        await test.page.keyboard.press('Enter');
        await test.dialog.getByRole('button', { name: 'Remove project', exact: true }).waitFor();
        await settled(test.page);
        const cancellation = await active(test.page);
        console.log(`OBSERVED ${JSON.stringify({ width, afterConfirmation: confirmation, afterCancel: cancellation, fakeRemovals: removals })}`);
        assert.equal(confirmation.tag, 'BODY', 'Original confirmation focus loss must be reproduced before production changes');
        assert.equal(cancellation.tag, 'BODY', 'Original Cancel focus loss must be reproduced before production changes');
      });
      continue;
    }
    await runCase('confirmation, Cancel, and Escape', width, async test => {
      await confirm(test); await assertConfirmationFocus(test);
      await test.dialog.getByRole('button', { name: 'Cancel', exact: true }).focus();
      await test.page.keyboard.press('Enter');
      await isFocused(test.dialog.getByRole('button', { name: 'Remove project', exact: true }), 'Cancel restores Remove project focus');
      assert.equal(removals, 0);
      await confirm(test); await assertConfirmationFocus(test);
      await test.page.keyboard.press('Escape');
      await test.dialog.waitFor({ state: 'hidden' });
      await settled(test.page); await survivingFocus(test, false);
    });
    for (const outcome of ['error', 'success']) {
      for (const dismissal of ['stay', 'Escape']) {
        await runCase(`pending deletion ${outcome}, ${dismissal}`, width, async test => {
          await confirm(test); await assertConfirmationFocus(test);
          const pending = await pendingDelete(test);
          try {
            if (dismissal === 'Escape') {
              await test.page.keyboard.press('Escape');
              await test.dialog.waitFor({ state: 'hidden' });
              await settled(test.page); await survivingFocus(test, false);
            }
            await pending.finish(outcome);
            if (outcome === 'success') {
              await test.dialog.waitFor({ state: 'hidden' });
              await test.opener.waitFor({ state: 'hidden' });
              await survivingFocus(test, true); assert.equal(removals, 1);
            } else if (dismissal === 'stay') {
              await test.dialog.getByRole('alert').waitFor();
              assert.equal(await test.dialog.getByRole('button', { name: 'Remove', exact: true }).isEnabled(), true);
              assert.equal(await test.dialog.evaluate(element => element.contains(document.activeElement)), true);
              await test.dialog.getByRole('button', { name: 'Cancel', exact: true }).focus();
              await test.page.keyboard.press('Enter');
              await isFocused(test.dialog.getByRole('button', { name: 'Remove project', exact: true }), 'Cancel after failure restores its trigger');
              await test.page.keyboard.press('Escape');
              await test.dialog.waitFor({ state: 'hidden' });
              await settled(test.page); await survivingFocus(test, false); assert.equal(removals, 0);
            } else { await survivingFocus(test, false); assert.equal(removals, 0); }
          } finally { pending.release(); }
        });
      }
    }
    await runCase('late deletion preserves newer search focus', width, async test => {
      await confirm(test); await assertConfirmationFocus(test);
      const pending = await pendingDelete(test);
      try {
        await test.page.keyboard.press('Escape');
        await test.dialog.waitFor({ state: 'hidden' });
        const search = test.page.getByRole('searchbox', { name: 'Search projects', exact: true });
        await search.fill('Surviving');
        await pending.finish('success');
        await isFocused(search, 'A completed deletion cannot steal newer search focus');
      } finally { pending.release(); }
    });
    await runCase('related-world deletion preserves the surviving origin opener', width, async test => {
      await test.page.keyboard.press('Escape');
      await test.dialog.waitFor({ state: 'hidden' }); await settled(test.page);
      const originOpener = test.page.locator('.project-grid').getByRole('button', { name: 'View Surviving fixture', exact: true });
      await originOpener.focus(); await test.page.keyboard.press('Enter');
      const originDialog = test.page.getByRole('dialog', { name: 'Surviving fixture', exact: true });
      await originDialog.getByRole('button', { name: 'Explore related Deletion focus fixture', exact: true }).focus();
      await test.page.keyboard.press('Enter'); await test.dialog.waitFor();
      await confirm(test); await assertConfirmationFocus(test);
      const pending = await pendingDelete(test);
      try {
        await test.page.keyboard.press('Escape');
        await test.dialog.waitFor({ state: 'hidden' }); await settled(test.page);
        await isFocused(originOpener, 'Escape from related details returns to the original surviving card');
        await pending.finish('success');
        await test.opener.waitFor({ state: 'hidden' });
        await isFocused(originOpener, 'A late related-world deletion leaves its surviving origin focused');
      } finally { pending.release(); }
    });
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  assert.equal(posts, 0); assert.equal(assetWrites, 0);
  assert.deepEqual(failures, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await vite.close();
  const resolved = path.resolve(temporary);
  assert.ok(path.isAbsolute(resolved) && path.dirname(resolved) === temporaryParent && path.basename(resolved).startsWith('turbo-project-delete-focus-'), 'Cleanup stays in the explicitly created temporary fixture directory');
  await rm(resolved, { recursive: true, force: true });
}
