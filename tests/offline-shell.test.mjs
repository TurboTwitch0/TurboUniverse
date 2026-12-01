import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://universe.test';
const oldHtml = '<html><script src="/assets/old.js"></script></html>';
const newHtml = '<html><script src="/assets/new.js"></script><link href="/assets/new.css" rel="stylesheet"></html>';
const html = value => new Response(value, { headers: { 'Content-Type': 'text/html' } });
const key = request => new URL(typeof request === 'string' ? request : request.url, origin).pathname;
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }

function fixture({ failAsset = false, holdAsset, denyPut = false, manifestAssets = ['/assets/new.js', '/assets/new.css', '/assets/lazy.js', '/assets/font.woff2'] } = {}) {
  const handlers = {}, stores = new Map(), writes = [];
  let offline = false;
  const fetch = async request => {
    const pathname = key(request);
    if (offline) throw new Error('Offline fixture');
    if (pathname === '/') return html(newHtml);
    if (pathname === '/offline-assets.json') return Response.json({ assets: manifestAssets });
    if (pathname === '/assets/lazy.js') {
      if (holdAsset) await holdAsset.promise;
      if (failAsset) throw new Error('Interrupted asset fetch');
    }
    return new Response('bytes: ' + pathname);
  };
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      match: async request => entries.get(key(request))?.clone(),
      put: async (request, response) => {
        if (denyPut) throw new DOMException('Storage full', 'QuotaExceededError');
        writes.push(key(request)); entries.set(key(request), response.clone());
      },
      delete: async request => entries.delete(key(request)),
      addAll: async requests => {
        // Cache.addAll commits its response batch only if every fetch succeeds.
        const responses = await Promise.all(requests.map(async request => [key(request), await fetch(request)]));
        for (const [pathname, response] of responses) { assert.equal(response.ok, true); entries.set(pathname, response.clone()); }
      },
    };
  };
  const caches = { open, match: async (request, options) => (await open(options.cacheName)).match(request) };
  const context = vm.createContext({ self: { location: { origin }, addEventListener: (name, handler) => { handlers[name] = handler; }, skipWaiting: async () => {} }, caches, fetch, Response, URL, Request });
  vm.runInContext(source, context);
  const name = vm.runInContext('SHELL_CACHE', context);
  stores.set(name, new Map([['/', html(oldHtml)], ['/assets/old.js', new Response('old working script')]]));
  return {
    writes, entries: stores.get(name), offline: () => { offline = true; },
    navigation() {
      let reply;
      const lifetimes = [];
      handlers.fetch({ request: { url: origin + '/', method: 'GET', mode: 'navigate' }, respondWith: value => { reply = value; }, waitUntil: value => lifetimes.push(value) });
      return { reply, settled: async () => { await reply; await Promise.all(lifetimes); } };
    },
    async install() { let pending; handlers.install({ waitUntil: value => { pending = value; } }); return pending; },
  };
}

test('a navigation asset failure preserves the last complete offline shell', async () => {
  const f = fixture({ failAsset: true });
  const navigation = f.navigation();
  assert.equal(await (await navigation.reply).text(), newHtml, 'Online content is still delivered');
  await navigation.settled();
  assert.equal(await f.entries.get('/').clone().text(), oldHtml, 'An incomplete release cannot replace the working offline page');
  f.offline();
  assert.equal(await (await f.navigation().reply).text(), oldHtml);
  assert.equal(await f.entries.get('/assets/old.js').clone().text(), 'old working script');
});

test('an installation asset failure preserves the previous complete shell in the same cache', async () => {
  const f = fixture({ failAsset: true });
  await assert.rejects(f.install(), /Interrupted asset fetch/);
  assert.equal(await f.entries.get('/').clone().text(), oldHtml, 'A failed worker installation cannot poison the existing offline page');
});

test('a mismatched release manifest cannot replace the complete offline shell', async () => {
  const f = fixture({ manifestAssets: ['/assets/another-release.js'] });
  const navigation = f.navigation();
  assert.equal(await (await navigation.reply).text(), newHtml);
  await navigation.settled();
  assert.equal(await f.entries.get('/').clone().text(), oldHtml);
});

test('denied snapshot writes keep live browsing and the previous offline page intact', async () => {
  const f = fixture({ denyPut: true });
  const navigation = f.navigation();
  assert.equal(await (await navigation.reply).text(), newHtml);
  await navigation.settled();
  assert.equal(await f.entries.get('/').clone().text(), oldHtml);
});

test('a navigation warms the complete new shell without delaying the live page', async () => {
  const hold = deferred();
  const f = fixture({ holdAsset: hold });
  try {
    const navigation = f.navigation();
    assert.equal(await (await navigation.reply).text(), newHtml);
    assert.equal(await f.entries.get('/').clone().text(), oldHtml, 'The old shell remains until all new deferred assets are saved');
    hold.resolve(); await navigation.settled();
    for (const asset of ['/assets/new.js', '/assets/new.css', '/assets/lazy.js', '/assets/font.woff2']) assert.ok(f.entries.has(asset), asset);
    assert.equal(await f.entries.get('/').clone().text(), newHtml);
    assert.ok(f.entries.has('/assets/old.js'), 'Existing open tabs retain their hashed assets');
    f.offline();
    assert.equal(await (await f.navigation().reply).text(), newHtml);
  } finally { hold.resolve(); }
});
