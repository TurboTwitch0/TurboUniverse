import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerSource = readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const files = version => ({ main: `/assets/main-${version}-001.js`, css: `/assets/style-${version}-002.css`, lazy: `/assets/lazy-${version}-003.js` });
const html = version => `<!doctype html><html data-shell="${version}"><head><title>Shell ${version}</title><link rel="stylesheet" href="${files(version).css}"></head><body><h1>Starting</h1><button id="feature">Open feature</button><output id="result"></output><script type="module" src="${files(version).main}"></script></body></html>`;
let version = 'A', workerRevision = 1, failLazy = null, holdFailedLazy = false;
let notifyHeld;
const heldRequests = [];
const externalRequests = [], errors = [];
const reply = (response, status, contentType, body) => { response.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' }); response.end(body); };
const server = createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/sw.js') return reply(response, 200, 'text/javascript', `${workerSource}\n// Native fixture revision ${workerRevision}\n`);
  if (pathname === '/') return reply(response, 200, 'text/html', html(version));
  if (pathname === '/offline-assets.json') return reply(response, 200, 'application/json', JSON.stringify({ assets: Object.values(files(version)) }));
  const asset = pathname.match(/^\/assets\/(main|style|lazy)-([ABC])-00[123]\.(js|css)$/);
  if (asset) {
    const [, kind, release] = asset;
    if (kind === 'lazy' && release === failLazy) {
      if (holdFailedLazy) { heldRequests.push(response); notifyHeld?.(); return; }
      return reply(response, 503, 'text/plain', 'The fixture deferred asset is unavailable.');
    }
    if (kind === 'style') return reply(response, 200, 'text/css', `body { --fixture-version: ${release}; font-family: sans-serif; }`);
    if (kind === 'lazy') return reply(response, 200, 'text/javascript', `export default 'Feature ${release}';`);
    return reply(response, 200, 'text/javascript', `document.body.dataset.booted='${release}'; document.querySelector('h1').textContent='${release}'; window.loadFeature=async()=>{ const module=await import('${files(release).lazy}'); document.querySelector('#result').textContent=module.default; return module.default; }; document.querySelector('#feature').onclick=()=>window.loadFeature();`);
  }
  // The worker's remaining static-shell requests need only successful local bytes.
  if (pathname.startsWith('/assets/')) return reply(response, 404, 'text/plain', 'Unknown fixture asset');
  return reply(response, 200, 'application/json', '{}');
});
server.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const executablePath = process.env.CHROMIUM_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(candidate => existsSync(candidate));
let browser;

async function booted(page, expected) {
  await page.waitForFunction(value => document.body.dataset.booted === value, expected);
  assert.equal(await page.locator('h1').innerText(), expected);
  assert.equal(await page.locator('body').evaluate(element => getComputedStyle(element).getPropertyValue('--fixture-version').trim()), expected, 'The cached stylesheet matches the running entry module');
}
async function snapshot(page) {
  return page.evaluate(async () => {
    const name = (await caches.keys()).find(key => key.startsWith('turbo-universe-shell-'));
    const cache = await caches.open(name);
    const cached = await cache.match('/');
    return { name, html: await cached.text(), manifest: await (await cache.match('/offline-assets.json')).json() };
  });
}
async function offlineFeature(page, expected) {
  assert.equal(await page.evaluate(() => window.loadFeature()), `Feature ${expected}`, 'A first deferred import works entirely offline');
  assert.equal(await page.locator('#result').innerText(), `Feature ${expected}`);
}

try {
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 900, height: 700 } });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    externalRequests.push(route.request().url()); return route.abort();
  });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin); await booted(page, 'A');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  assert.match((await snapshot(page)).html, /data-shell="A"/);

  version = 'B'; failLazy = 'B'; holdFailedLazy = true;
  const held = new Promise(resolve => { notifyHeld = resolve; });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await booted(page, 'B');
  await Promise.race([held, new Promise((_, reject) => setTimeout(() => reject(new Error('The B deferred snapshot request did not arrive.')), 10000))]);
  assert.equal(heldRequests.length > 0, true, 'Online B boots while its background deferred cache write is still held');
  for (const response of heldRequests.splice(0)) reply(response, 503, 'text/plain', 'Failed B deferred asset');
  holdFailedLazy = false;
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' }); await booted(page, 'A');
  await offlineFeature(page, 'A');
  assert.match((await snapshot(page)).html, /data-shell="A"/);
  console.log('PASS failed B warming keeps online navigation fast and offline A entry/CSS/deferred feature usable');

  await context.setOffline(false); failLazy = null;
  await page.goto(origin); await booted(page, 'B');
  await page.waitForFunction(async lazy => {
    const name = (await caches.keys()).find(key => key.startsWith('turbo-universe-shell-'));
    const cache = await caches.open(name);
    const shell = await cache.match('/');
    return (await shell.text()).includes('data-shell="B"') && Boolean(await cache.match(lazy));
  }, files('B').lazy);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' }); await booted(page, 'B');
  await offlineFeature(page, 'B');
  assert.deepEqual((await snapshot(page)).manifest.assets, Object.values(files('B')));
  console.log('PASS complete B warming publishes B and its deferred feature for an offline reload');

  await context.setOffline(false); version = 'C'; failLazy = 'C'; workerRevision++;
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    window.fixtureInstallState = 'checking';
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      window.fixtureInstallState = installing.state;
      installing.addEventListener('statechange', () => { window.fixtureInstallState = installing.state; });
    }, { once: true });
    await registration.update();
  });
  await page.waitForFunction(() => window.fixtureInstallState === 'redundant');
  const retained = await snapshot(page);
  assert.match(retained.html, /data-shell="B"/);
  assert.deepEqual(retained.manifest.assets, Object.values(files('B')));
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' }); await booted(page, 'B');
  await offlineFeature(page, 'B');
  console.log('PASS failed C install in the same cache leaves the complete B offline snapshot intact');
  assert.deepEqual(errors, []); assert.deepEqual(externalRequests, []);
  await context.close();
} finally {
  for (const response of heldRequests.splice(0)) response.destroy();
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
