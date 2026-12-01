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

async function overlappingFixture({ holdOlder = 'asset', failNewer = false } = {}) {
  const held = deferred(), entered = deferred(), newerAssetsReady = deferred();
  const handlers = {}, entries = new Map(), publications = [], writeRequests = [];
  let version = 'A';
  const page = release => new Response(`<html data-release="${release}"><script src="/assets/${release}.js"></script></html>`, { headers: { 'Content-Type': 'text/html', 'X-Fixture-Release': release } });
  const fetch = async request => {
    const pathname = key(request), release = version;
    if (pathname === '/') return page(release);
    if (pathname === '/offline-assets.json') return Response.json({ assets: [`/assets/${release}.js`, `/assets/${release}-lazy.js`] }, { headers: { 'X-Fixture-Release': release } });
    if (pathname === '/assets/B-lazy.js' && holdOlder === 'asset') { entered.resolve(); await held.promise; }
    if (pathname === '/assets/C-lazy.js' && failNewer) throw new Error('Newer asset failed');
    return new Response('asset ' + pathname);
  };
  const cache = {
    match: async request => entries.get(key(request))?.clone(),
    put: async (request, response) => {
      const pathname = key(request), release = response.headers.get('X-Fixture-Release');
      writeRequests.push({ pathname, release });
      if (release === 'B' && pathname === holdOlder) { entered.resolve(); await held.promise; }
      entries.set(pathname, response.clone());
      if (pathname === '/') publications.push(release);
    },
    addAll: async requests => {
      const batch = await Promise.all(requests.map(async request => [key(request), await fetch(request)]));
      for (const [pathname, response] of batch) entries.set(pathname, response.clone());
      if (requests.includes('/assets/C-lazy.js')) newerAssetsReady.resolve();
    },
  };
  const context = vm.createContext({ self: { location: { origin }, addEventListener: (name, handler) => { handlers[name] = handler; }, skipWaiting: async () => {} }, caches: { open: async () => cache }, fetch, Response, URL });
  vm.runInContext(source, context);
  let installed;
  handlers.install({ waitUntil: promise => { installed = promise; } });
  await installed;
  assert.deepEqual(publications, ['A'], 'Every ordering case begins with a completed installation');
  publications.length = 0; writeRequests.length = 0;
  return {
    publications, writeRequests, entered: entered.promise, newerAssetsReady: newerAssetsReady.promise,
    release: () => held.resolve(),
    cached: async () => (await cache.match('/')).text(),
    navigation(release) {
      version = release;
      let reply; const lifetimes = [];
      handlers.fetch({ request: { url: origin + '/', method: 'GET', mode: 'navigate' }, respondWith: promise => { reply = promise; }, waitUntil: promise => lifetimes.push(promise) });
      return { reply, settled: () => Promise.all(lifetimes) };
    },
  };
}

test('an older overlapping asset snapshot cannot roll back a newer complete page', async () => {
  const f = await overlappingFixture();
  try {
    const older = f.navigation('B'); await older.reply; await f.entered;
    const newer = f.navigation('C'); await newer.reply; await newer.settled();
    f.release(); await older.settled();
    assert.deepEqual(f.publications, ['C']);
    assert.match(await f.cached(), /data-release="C"/);
  } finally { f.release(); }
});

for (const holdOlder of ['/offline-assets.json', '/']) {
  test(`an older pending ${holdOlder} write cannot settle after newer snapshot publication`, async () => {
    const f = await overlappingFixture({ holdOlder });
    try {
      const older = f.navigation('B'); await older.reply; await f.entered;
      const newer = f.navigation('C'); await newer.reply; await f.newerAssetsReady;
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(f.writeRequests.some(request => request.release === 'C'), false, 'New publication waits for the older in-flight storage write');
      f.release(); await Promise.all([older.settled(), newer.settled()]);
      assert.equal(f.publications.at(-1), 'C');
      assert.match(await f.cached(), /data-release="C"/);
    } finally { f.release(); }
  });
}

test('a failed newer overlapping snapshot leaves a complete page and permits the older valid one', async () => {
  const f = await overlappingFixture({ failNewer: true });
  try {
    const older = f.navigation('B'); await older.reply; await f.entered;
    const newer = f.navigation('C'); await newer.reply; await newer.settled();
    assert.match(await f.cached(), /data-release="A"/);
    f.release(); await older.settled();
    assert.deepEqual(f.publications, ['B']);
    assert.match(await f.cached(), /data-release="B"/);
  } finally { f.release(); }
});
