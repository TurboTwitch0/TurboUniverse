import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import express from 'express';
import { chromium } from 'playwright';
import { createVercelApp } from '../api/index.mjs';
import catalog from '../server/catalog.json' with { type: 'json' };

const api = createVercelApp({ blobToken: '', adminKey: '' });
const app = express();
app.use((req, res, next) => req.path.startsWith('/api/') ? api(req, res, next) : next());
app.use(express.static('dist'));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const chat = catalog.find(project => project.title === 'TurboChat');
const errors = [];
let browser;

async function newPage(width, height, settings = {}) {
  const context = await browser.newContext({
    viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block',
    hasTouch: width <= 500, isMobile: width <= 500, ...settings,
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  return page;
}

function homeSearch(page) {
  return page.getByRole('combobox', { name: 'Search websites and apps' });
}

async function ready(page, path = '/') {
  await page.goto(origin + path);
  await page.locator('.project-card').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function verifyLayout(page, layout) {
  await page.locator(`.project-grid[data-layout="${layout}"] .project-card`).first().waitFor();
  const controls = page.getByRole('group', { name: 'Collection layout' });
  assert.equal(await controls.getByRole('button', { pressed: true }).getAttribute('aria-label'), layout === 'list' ? 'List view' : 'Grid view');
  const clipped = await page.locator('.site-header, .collection-toolbar, .project-grid, .project-card, .filters, .project-card-actions')
    .evaluateAll(nodes => nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className));
  assert.deepEqual(clipped, []);
}

async function verifyHomeViewport() {
  for (const [width, height, mode] of [
    [1366, 660, 'space'], [2560, 1440, 'earth'], [1600, 521, 'space'],
    [390, 844, 'space'], [320, 568, 'space'], [844, 390, 'earth'],
  ]) {
    const page = await newPage(width, height);
    await page.addInitScript(({ mode, id }) => {
      localStorage.setItem('turbo-universe-appearance', JSON.stringify({ mode, season: 'winter', scheme: 'dark' }));
      localStorage.setItem('turbo-universe-recent-worlds', JSON.stringify([id]));
    }, { mode, id: chat.id });
    await page.route('**/release.json', route => route.fulfill({ json: {
      id: 'viewport-test', title: 'An update', description: 'New worlds are available.', publishedAt: new Date(Date.now() - 60000).toISOString(),
    } }));
    await ready(page);
    await page.getByRole('status', { name: 'Latest update' }).waitFor();
    await page.locator('.personal-shortcut').first().waitFor();
    const bounds = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const hero = rect('.cinematic-hero');
      const artwork = getComputedStyle(document.querySelector('.cinematic-hero'));
      const sections = ['.update-announcement', '.atmosphere-toolbar', '.hero-search', '.personal-launchpad', '.popular-worlds', '#projects'];
      return {
        fillsScreen: artwork.backgroundImage.includes('url(') && artwork.backgroundSize.includes('cover') &&
          hero.top === rect('.site-header').bottom && hero.left === 0 &&
          hero.width === innerWidth && Math.abs(hero.bottom - innerHeight) < 1,
        fits: rect('.hero-actions').bottom <= rect('.hero-bottom').top && rect('.hero-bottom').bottom <= innerHeight,
        visibleEarly: sections.filter(selector => rect(selector).top < innerHeight),
      };
    });
    assert.deepEqual(bounds, { fillsScreen: true, fits: true, visibleEarly: [] }, 'First screen at ' + width + '×' + height);
    await page.getByRole('button', { name: 'The life of Turbo' }).click();
    await page.locator('.film-dialog').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.film-dialog').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Begin exploring' }).click();
    await page.waitForFunction(() => {
      const controls = document.querySelector('.appearance-bar').getBoundingClientRect();
      return controls.top >= document.querySelector('.site-header').getBoundingClientRect().bottom && controls.bottom <= innerHeight;
    });
    if (height >= 568) assert.ok(await homeSearch(page).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    assert.equal(page.url(), origin + '/', 'The scroll cue keeps the visitor on the home page');
    await page.getByRole('button', { name: 'Find your next world' }).click();
    await page.locator('.collection-page').waitFor();
    if (height >= 800) {
      assert.ok(await page.locator('.collection-page .section-kicker').evaluate(el =>
        el.getBoundingClientRect().top >= document.querySelector('.site-header').getBoundingClientRect().bottom
      ), 'The sticky header leaves the collection introduction visible');
    }
    await page.context().close();
  }
  console.log('PASS Full-screen home artwork, story, scroll cue and collection navigation');
}

async function verifySearch() {
  const page = await newPage(1440, 900);
  const initial = '/?campaign=test&type=app&sort=az&category=Tools';
  await ready(page, initial);
  const input = homeSearch(page);
  const suggestions = page.getByRole('listbox', { name: 'Matching worlds' });
  const options = suggestions.getByRole('option');
  await input.fill('turbo');
  assert.equal(await options.count(), 4);
  assert.equal(await options.first().locator('strong').textContent(), 'Turbo', 'Exact title wins over prefixes');
  assert.equal(page.url(), origin + initial, 'A draft leaves the current URL and filters alone');
  await input.press('Escape');
  assert.equal(await input.inputValue(), 'turbo');
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  for (const [key, index] of [['ArrowDown', 0], ['ArrowUp', 3], ['ArrowDown', 0], ['ArrowDown', 1]]) {
    await input.press(key);
    assert.equal(await input.getAttribute('aria-activedescendant'), await options.nth(index).getAttribute('id'));
    assert.equal(await options.nth(index).getAttribute('aria-selected'), 'true');
  }
  await input.fill('Turbo Chat');
  await input.press('ArrowDown');
  await input.press('Enter');
  await page.getByRole('dialog', { name: 'TurboChat' }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('world'), chat.id);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  await input.fill('  chat  ');
  assert.match(await suggestions.innerText(), /Google sign-in required/);
  await input.press('Enter');
  const search = page.getByRole('searchbox', { name: 'Search projects' });
  await page.locator('.collection-page').waitFor();
  assert.equal(await search.inputValue(), 'chat');
  assert.equal(await search.evaluate(el => el === document.activeElement), true);
  assert.deepEqual([...new URL(page.url()).searchParams], [['campaign', 'test'], ['q', 'chat']]);
  assert.equal(new URL(page.url()).hash, '#collection');
  await verifyLayout(page, 'grid');
  assert.equal(await page.getByLabel('Sort worlds').locator('option:checked').textContent(), 'Best match');
  assert.equal(await page.locator('.project-card h3').first().textContent(), 'TurboChat');
  await page.reload();
  await verifyLayout(page, 'grid');
  assert.equal(await search.inputValue(), 'chat');
  await page.goBack();
  await input.waitFor();
  assert.equal(page.url(), origin + initial);
  await input.fill('zzzz-unmatched');
  assert.match(await page.locator('.suggestions-summary').innerText(), /No matches/);
  await page.getByRole('button', { name: 'Clear home search' }).click();
  assert.equal(await input.inputValue(), '');
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  await page.context().close();
  console.log('PASS Home keyboard previews, ranking, dismissal, focus, search submission, reload and history');
}

async function verifyMobile() {
  const page = await newPage(390, 844);
  await ready(page);
  const input = homeSearch(page);
  await input.fill('TurboChat');
  await page.getByRole('option', { name: /TurboChat/ }).tap();
  await page.getByRole('dialog', { name: 'TurboChat' }).waitFor();
  await page.getByRole('button', { name: 'Close project' }).tap();
  await page.getByRole('button', { name: 'Clear home search' }).tap();
  await input.fill('TurboWatch');
  assert.match(await page.getByRole('listbox', { name: 'Matching worlds' }).innerText(), /Setup pending/);
  await page.getByRole('button', { name: 'Search the collection' }).tap();
  await page.locator('.collection-page').waitFor();
  await verifyLayout(page, 'list');
  const first = page.locator('.project-card').first();
  assert.ok((await first.boundingBox()).y < 650, 'The first mobile result is visible on arrival');
  await first.getByRole('heading', { name: 'TurboWatch', exact: true }).waitFor();
  assert.match(await first.locator('.project-card-actions').innerText(), /SETUP PENDING/);
  const preview = async () => {
    // Tap the thumbnail or artwork, away from the title text itself.
    await first.locator('.project-art').tap({ position: { x: 18, y: 20 } });
    await page.getByRole('dialog', { name: 'TurboWatch' }).waitFor();
    await page.getByRole('button', { name: 'Close project' }).tap();
  };
  await preview();
  await first.getByRole('button', { name: 'Save TurboWatch', exact: true }).tap();
  await first.getByRole('button', { name: 'Unsave TurboWatch', exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0, 'Saving does not also open the preview');
  await page.getByRole('button', { name: 'Grid view' }).tap();
  await verifyLayout(page, 'grid');
  await preview();
  assert.equal(await first.locator('.save-project-button').getAttribute('aria-pressed'), 'true');
  await page.reload();
  await verifyLayout(page, 'grid');
  const second = await page.context().newPage();
  await ready(second, '/#collection');
  await verifyLayout(second, 'grid');
  await second.getByRole('button', { name: 'List view' }).click();
  await verifyLayout(page, 'list');
  await page.setViewportSize({ width: 1200, height: 850 });
  await verifyLayout(page, 'list');
  await second.close();
  await page.context().close();
  console.log('PASS Touch previews, pending links, save and layout persistence across tabs and viewport changes');
}

async function verifyDirectLaunch() {
  const page = await newPage(1280, 820);
  await page.context().route(`${chat.url}**`, route => route.fulfill({ contentType: 'text/html', body: '<title>Local launch fixture</title>' }));
  await ready(page);
  const launch = page.locator('.popular-worlds').getByRole('link', { name: 'Open TurboChat', exact: true });
  assert.equal(await launch.getAttribute('href'), chat.url);
  assert.equal(await launch.getAttribute('rel'), 'noopener noreferrer');
  const [popup] = await Promise.all([page.waitForEvent('popup'), launch.click()]);
  assert.equal(popup.url(), chat.url);
  assert.equal(await popup.evaluate(() => window.opener), null);
  await popup.close();
  await page.getByRole('button', { name: 'Revisit TurboChat', exact: true }).waitFor();
  assert.equal(await page.locator('.personal-shortcut strong').first().textContent(), 'TurboChat');
  await page.context().close();
  console.log('PASS A popular world opens securely and appears in recent shortcuts');
}

async function verifyRecovery() {
  const page = await newPage(320, 640);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage denied', 'SecurityError'); } });
  });
  let attempts = 0;
  await page.route('**/api/projects', route => ++attempts === 1 ? route.fulfill({ status: 503 }) : route.continue());
  await page.goto(origin);
  await page.getByRole('heading', { name: 'We lost the signal.' }).waitFor();
  const input = homeSearch(page);
  await input.fill('chat');
  assert.match(await page.locator('.suggestions-summary').innerText(), /unavailable/i);
  await input.press('Enter');
  await verifyLayout(page, 'list');
  assert.equal(attempts, 2);
  assert.equal(await page.getByRole('searchbox', { name: 'Search projects' }).inputValue(), 'chat');
  await page.setViewportSize({ width: 980, height: 800 });
  await verifyLayout(page, 'grid');
  await page.setViewportSize({ width: 320, height: 640 });
  await verifyLayout(page, 'list');
  await page.getByRole('button', { name: 'Grid view' }).click();
  await verifyLayout(page, 'grid');
  await page.context().close();
  console.log('PASS Search retries failed loading and layout selection survives denied storage for this visit');
}

async function verifyOffline() {
  const page = await newPage(390, 844, { serviceWorkers: 'allow' });
  await ready(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload();
  await page.waitForFunction(async () => !!(await caches.match('/api/projects')));
  await page.context().setOffline(true);
  await page.reload();
  await page.locator('.offline-banner').waitFor();
  const input = homeSearch(page);
  await input.fill('Turbo games');
  await page.getByRole('option', { name: /TurboGames/ }).waitFor();
  await input.press('Enter');
  await verifyLayout(page, 'list');
  assert.equal(await page.locator('.project-card h3').first().textContent(), 'TurboGames');
  await page.context().close();
  console.log('PASS A previously loaded catalog supports previews and full results offline');
}

try {
  browser = await chromium.launch({ executablePath, headless: true });
  await verifyHomeViewport();
  await verifySearch();
  await verifyMobile();
  await verifyDirectLaunch();
  await verifyRecovery();
  await verifyOffline();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
