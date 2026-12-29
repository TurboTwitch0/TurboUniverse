import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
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

const checkedOn = 'November 30, 2026';
const googleMessage = `Google requested sign-in during the check on ${checkedOn}. Access depends on the account and the site's sharing settings.`;
const checked = [
  {
    title: 'Better NEISD Launchpad',
    url: 'https://sites.google.com/stu.neisd.net/better-neisd-launchpad/home',
    label: 'Page unavailable at last check',
    action: 'Check original page',
    message: `This address did not open when checked on ${checkedOn}. You can try the original page in case it has returned.`,
  },
  {
    title: 'koolkats6',
    url: 'https://sites.google.com/stu.neisd.net/koolkats6/home',
    label: 'Google sign-in may be needed', action: 'Open Google page', message: googleMessage,
  },
  {
    title: 'UniverseChat',
    url: 'https://sites.google.com/view/turbochat/full-page-embed',
    label: 'Google sign-in required', action: 'Open Google page',
    checkedOn: 'December 17, 2026',
    message: "On December 17, 2026, this link sent signed-out visitors to Google sign-in. Access depends on the account and the site's sharing settings.",
  },
];

const root = fileURLToPath(new URL('../', import.meta.url));
const screenshots = path.resolve(process.env.LINK_CHECK_OUTPUT_DIR || path.join(tmpdir(), 'turbouniverse-link-checks'));
const temporary = await mkdtemp(path.join(tmpdir(), 'turbo-link-checks-'));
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
const externalRequests = [];
let browser;

async function assertLink(link, { url, action }) {
  assert.equal((await link.innerText()).trim(), action);
  assert.equal(await link.getAttribute('href'), url);
  assert.equal(await link.getAttribute('target'), '_blank');
  const rel = (await link.getAttribute('rel') || '').split(/\s+/);
  assert.ok(rel.includes('noopener') && rel.includes('noreferrer'), 'Original destination remains a secure new-tab link');
}

function projectCard(page, title) {
  return page.locator('.project-grid .project-card').filter({ has: page.getByRole('button', { name: `View ${title}`, exact: true }) });
}

async function closeDetails(page) {
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
}

try {
  await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch({ executablePath, headless: true });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      externalRequests.push(route.request().url());
      return route.abort();
    });
    let projects = catalog;
    await context.route('**/api/projects', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects }) }));
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/#collection`);
    await projectCard(page, checked[0].title).waitFor();

    for (const expected of checked) {
      const card = projectCard(page, expected.title);
      assert.equal(await card.count(), 1);
      const note = card.getByRole('note');
      await note.getByText(expected.label, { exact: true }).waitFor();
      assert.equal(await note.locator('small').innerText(), `Checked ${expected.checkedOn ?? checkedOn}`);
      assert.equal(await note.getAttribute('title'), expected.message);
      assert.equal(await note.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'Compact link notice fits its card');
      await assertLink(card.locator('.card-launch'), expected);
      if (width === 390 && expected.title === 'Better NEISD Launchpad') {
        await card.scrollIntoViewIfNeeded();
        await page.evaluate(() => document.fonts.ready);
        await card.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode().catch(() => {}))));
        await card.screenshot({ path: path.join(screenshots, 'link-check-card-mobile.png'), animations: 'disabled' });
      }
      await card.getByRole('button', { name: `View ${expected.title}`, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: expected.title, exact: true });
      await dialog.waitFor();
      await dialog.getByRole('note').getByText(expected.label, { exact: true }).waitFor();
      assert.equal(await dialog.getByRole('note').locator('p').innerText(), expected.message);
      await assertLink(dialog.locator('.detail-actions > a.primary-button'), expected);
      assert.equal(await dialog.getByRole('note').evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'Full link notice fits its dialog');
      if (width === 1440 && expected.title === 'Better NEISD Launchpad') {
        await page.evaluate(() => document.fonts.ready);
        await dialog.screenshot({ path: path.join(screenshots, 'link-check-details-desktop.png'), animations: 'disabled' });
      }
      await closeDetails(page);
    }
    assert.equal(await page.locator('.project-grid .link-check-note').count(), 3, 'Only the three dated destinations have catalog notices');

    const pending = catalog.find(project => project.title === 'TurboWatch');
    assert.equal(pending.status, 'setup-pending');
    const pendingCard = projectCard(page, pending.title);
    assert.equal(await pendingCard.getByRole('note').count(), 0);
    await assertLink(pendingCard.locator('.card-launch'), { url: pending.url, action: 'View on GitHub' });
    await pendingCard.getByRole('button', { name: `View ${pending.title}`, exact: true }).click();
    const pendingDialog = page.getByRole('dialog', { name: pending.title, exact: true });
    await pendingDialog.waitFor();
    await assertLink(pendingDialog.locator('.detail-actions > a.primary-button'), { url: pending.url, action: 'View project on GitHub' });
    assert.equal(await pendingDialog.getByRole('note').count(), 0);
    await closeDetails(page);

    const replacement = 'https://example.com/updated-launchpad';
    projects = catalog.map(project => project.title === checked[0].title ? { ...project, url: replacement } : project);
    await page.reload();
    const replacedCard = projectCard(page, checked[0].title);
    await replacedCard.waitFor();
    assert.equal(await replacedCard.getByRole('note').count(), 0, 'A replacement address does not inherit the old dated notice');
    await assertLink(replacedCard.locator('.card-launch'), { url: replacement, action: 'Open world' });
    await replacedCard.getByRole('button', { name: `View ${checked[0].title}`, exact: true }).click();
    const replacedDialog = page.getByRole('dialog', { name: checked[0].title, exact: true });
    await replacedDialog.waitFor();
    assert.equal(await replacedDialog.getByRole('note').count(), 0);
    await assertLink(replacedDialog.locator('.detail-actions > a.primary-button'), { url: replacement, action: 'Explore website' });
    await closeDetails(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await context.close();
    console.log(`PASS ${width}px three dated notices, exact actions, full detail messages, secure original hrefs, replacement URL, and pending GitHub flow`);
  }
  assert.deepEqual(errors, [], 'Link notices create no browser runtime errors');
  assert.deepEqual(externalRequests, [], 'Link checks never navigate to or request external destinations');
  console.log(`Automated local fixture previews: ${screenshots}`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await vite.close();
  const cleanupTarget = path.resolve(temporary);
  if (path.dirname(cleanupTarget) !== path.resolve(tmpdir()) || !path.basename(cleanupTarget).startsWith('turbo-link-checks-')) throw new Error('Unexpected fixture cleanup directory');
  await rm(cleanupTarget, { recursive: true, force: true });
}
