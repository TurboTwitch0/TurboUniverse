import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import express from 'express';
import { chromium } from 'playwright';
import { createVercelApp } from '../api/index.mjs';
import catalog from '../server/catalog.json' with { type: 'json' };

const app = express();
const api = createVercelApp({ blobToken: '', adminKey: '' });
app.use((req, res, next) => req.path.startsWith('/api/') ? api(req, res, next) : next());
app.use(express.static(process.env.TURBO_SMOKE_DIST || 'dist'));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
let cases = 0;

async function deferClipboard(page) {
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => new Promise((resolve, reject) => {
      window.finishCopy = () => resolve();
      window.denyCopy = () => reject(new Error('Clipboard permission denied'));
    }) },
  }));
}
async function denyCopy(page) {
  await page.evaluate(() => window.denyCopy());
}
async function selected(field) {
  assert.equal(await field.evaluate(node => node === document.activeElement
    && node.selectionStart === 0 && node.selectionEnd === node.value.length), true);
}
async function samples(page) {
  await page.goto(`${origin}/#ai`);
  await page.getByRole('button', { name: 'Sample tour', exact: true }).click();
  await page.locator('.ai-section:visible .ai-starters button').click();
  return page.locator('.ai-section:visible .ai-message-sample').last();
}

try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH
    || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined), headless: true });
  for (const width of [1440, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', route => /^https?:/.test(route.request().url())
      && !route.request().url().startsWith(`${origin}/`) ? route.abort() : route.continue());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      const reply = await samples(page);
      const copy = reply.getByRole('button', { name: /^Copy sample reply/ });
      const manual = reply.getByRole('textbox', { name: /^Text of sample reply/ });
      const prompt = page.getByRole('textbox', { name: 'Your prompt', exact: true });
      await deferClipboard(page);
      await copy.click();
      await prompt.fill('Keep my newer question');
      await prompt.evaluate(node => node.setSelectionRange(5, 10));
      await denyCopy(page);
      await manual.waitFor();
      assert.equal(await prompt.evaluate(node => node === document.activeElement && node.selectionStart === 5 && node.selectionEnd === 10), true,
        'A slow copy denial must preserve focus and selection in a newer prompt');
      assert.equal(await prompt.inputValue(), 'Keep my newer question');
      cases++;

      await copy.click();
      await denyCopy(page);
      await page.waitForFunction(() => document.activeElement?.matches('.ai-copy-fallback textarea'));
      await selected(manual);
      cases++;

      await copy.click();
      const local = page.getByRole('button', { name: 'Free local AI', exact: true });
      await local.click();
      await denyCopy(page);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await local.evaluate(node => node === document.activeElement), true, 'Hidden replies cannot take focus from another AI experience');
      cases++;

      const world = catalog.find(project => project.title === 'TurboGames');
      await page.goto(`${origin}/?world=${world.id}&campaign=private#collection`);
      await page.getByRole('button', { name: 'Close project', exact: true }).waitFor();
      await deferClipboard(page);
      const share = page.getByRole('button', { name: 'Copy world link', exact: true });
      const save = page.getByRole('dialog').getByRole('button', { name: /^(Save this world|World saved)$/ });
      await share.click();
      await save.click();
      await denyCopy(page);
      const link = page.getByRole('textbox', { name: 'World link', exact: true });
      await link.waitFor();
      assert.equal(await save.evaluate(node => node === document.activeElement), true, 'A slow link-copy denial must preserve the newer dialog action');
      const url = new URL(await link.inputValue());
      assert.equal(url.searchParams.get('world'), world.id);
      assert.equal(url.searchParams.has('campaign'), false);
      cases++;

      await share.click();
      await denyCopy(page);
      await page.waitForFunction(() => document.activeElement?.matches('.world-link-fallback input'));
      await selected(link);
      await share.click();
      await page.getByRole('button', { name: 'Close project', exact: true }).click();
      await denyCopy(page);
      assert.equal(await page.getByRole('dialog').count(), 0, 'A copy completion cannot reopen a dismissed world');
      cases++;
      assert.deepEqual(errors, []);
      console.log(`PASS: ${width}px delayed clipboard denial, retry selection, hidden replies, world sharing, and dismissal`);
    } finally { await context.close(); }
  }
  console.log(`Copy focus: ${cases} browser groups passed without external requests or model downloads.`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
