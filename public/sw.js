/* TurboUniverse: retain the app shell and last successful project list offline. */
const VERSION = 'v34-local-ai';
const SHELL_CACHE = `turbo-universe-shell-${VERSION}`;
const PROJECT_CACHE = `turbo-universe-projects-${VERSION}`;
let projectRequestSequence = 0;
let newestSuccessfulProjectRequest = 0;
let projectCacheWrites = Promise.resolve();
let shellRequestSequence = 0;
let newestCompleteShellRequest = 0;
let shellSnapshotWrites = Promise.resolve();
const SHELL_FILES = [
  '/', '/release.json', '/offline-assets.json', '/local-ai-notices.txt', '/manifest.webmanifest', '/favicon.svg', '/icon.svg', '/icon-192.png', '/icon-512.png',
  '/images/cinematic-horizon.webp', '/images/cinematic-nebula.webp',
  '/images/winter-orbit.webp', '/images/winter-orbit-mobile.webp',
  '/images/christmas-forest.webp', '/images/christmas-forest-mobile.webp',
  '/images/earth-hero.webp', '/images/earth-detail.webp', '/images/earth-spring.webp', '/images/earth-winter.webp',
  ...Array.from({ length: 6 }, (_, index) => `/images/space-${String(index + 1).padStart(2, '0')}.webp`),
];

// A completed 200 response may still be a gateway page or unusable payload.
// Only the collection contract consumed by the app can replace offline worlds.
async function usableProjectSnapshot(response) {
  if (!response?.ok) return false;
  try {
    const value = await response.clone().json();
    if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.projects)) return false;
    const identifiers = new Set();
    return value.projects.every(project => {
      if (!project || typeof project !== 'object' || Array.isArray(project) ||
          typeof project.id !== 'string' || !project.id.trim() || identifiers.has(project.id) ||
          typeof project.title !== 'string' || !project.title.trim() ||
          !['website', 'app'].includes(project.type) || typeof project.url !== 'string' ||
          typeof project.description !== 'string' || typeof project.category !== 'string' ||
          !Number.isInteger(project.year) || typeof project.featured !== 'boolean' ||
          typeof project.createdAt !== 'string') return false;
      identifiers.add(project.id);
      return true;
    });
  } catch { return false; }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const sequence = ++shellRequestSequence;
    const cache = await caches.open(SHELL_CACHE);
    // A failed install must leave the previous page and its asset graph usable.
    await cache.addAll(SHELL_FILES.filter(file => !['/', '/offline-assets.json'].includes(file)));
    await cacheShellSnapshot(await fetch('/', { cache: 'reload' }), sequence);
    await self.skipWaiting();
  })());
});

// Carry over only identical hashed runtimes that this browser already requested.
// An upgrade must never opt a visitor into a model or runtime download.
async function retainOptionalAssets(keys) {
  const previous = keys.filter(key => key.startsWith('turbo-universe-shell-') && key !== SHELL_CACHE);
  if (!previous.length) return;
  const shell = await caches.open(SHELL_CACHE);
  const manifest = await shell.match('/offline-assets.json');
  const assets = manifest && (await manifest.json()).onDemand;
  if (!Array.isArray(assets)) return;
  for (const asset of assets) {
    if (typeof asset !== 'string' || !/^\/assets\/[\w.-]+\.(js|wasm)$/.test(asset) || await shell.match(asset)) continue;
    for (const key of previous) {
      const response = await (await caches.open(key)).match(asset);
      if (response?.ok) { await shell.put(asset, response); break; }
    }
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // The last collection may have been fetched by the previous worker while
    // this update installed. Carry it forward before retiring that cache.
    try {
      const projects = await caches.open(PROJECT_CACHE);
      if (!(await usableProjectSnapshot(await projects.match('/api/projects')))) {
        await projects.delete('/api/projects');
        for (const key of keys.filter(key => key.startsWith('turbo-universe-projects-') && key !== PROJECT_CACHE).reverse()) {
          const previous = await (await caches.open(key)).match('/api/projects');
          if (await usableProjectSnapshot(previous)) { await projects.put('/api/projects', previous); break; }
        }
      }
    } catch { /* Updating must still work when this device denies storage. */ }
    try { await retainOptionalAssets(keys); } catch { /* Optional files can be requested again online. */ }
    await Promise.all(keys.filter((key) => key.startsWith('turbo-universe-') && ![SHELL_CACHE, PROJECT_CACHE].includes(key)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function cacheResponse(cacheName, request, response) {
  if (response.ok && response.type !== 'opaque') {
    try {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
    } catch { /* Storage limits must not interrupt a successful live response. */ }
  }
  return response;
}

async function cacheShellSnapshot(response, sequence) {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('The app shell could not load.');
  const html = await response.clone().text();
  const assets = [...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(match => match[1]))];
  if (!assets.some(asset => /\.js$/.test(asset))) throw new Error('The app shell has no entry script.');
  const manifestResponse = await fetch('/offline-assets.json', { cache: 'reload' });
  if (!manifestResponse.ok) throw new Error('The offline asset list could not load.');
  const manifest = await manifestResponse.clone().json();
  if (!Array.isArray(manifest.assets)) throw new Error('The offline asset list is invalid.');
  const appAssets = manifest.assets.filter(asset => typeof asset === 'string' && asset.startsWith('/assets/'));
  if (!assets.every(asset => appAssets.includes(asset))) throw new Error('The page and offline asset list are from different releases.');
  const cache = await caches.open(SHELL_CACHE);
  const missing = [];
  for (const asset of [...new Set([...assets, ...appAssets])]) if (!(await cache.match(asset))) missing.push(asset);
  if (missing.length) await cache.addAll(missing);
  // Keep existing hashed assets for open tabs; publish the new page only after
  // all of its entry and deferred screens are available for an offline launch.
  newestCompleteShellRequest = Math.max(newestCompleteShellRequest, sequence);
  const pending = shellSnapshotWrites.then(async () => {
    if (sequence < newestCompleteShellRequest) return;
    await cache.put('/offline-assets.json', manifestResponse);
    if (sequence < newestCompleteShellRequest) return;
    await cache.put('/', response);
  });
  shellSnapshotWrites = pending.catch(() => {});
  await pending;
}

// Cross-tab fetches can finish out of order. Serialize cache writes and keep
// the newest successful request; a slow older response must not replace it.
async function cacheProjectResponse(request, response, sequence) {
  // Validate before advancing request order: an invalid newer response cannot
  // suppress an older, complete collection that is still arriving.
  if (!(await usableProjectSnapshot(response))) return;
  newestSuccessfulProjectRequest = Math.max(newestSuccessfulProjectRequest, sequence);
  const pending = projectCacheWrites.then(async () => {
    if (sequence < newestSuccessfulProjectRequest) return;
    await cacheResponse(PROJECT_CACHE, request, response);
  });
  projectCacheWrites = pending.catch(() => {});
  return pending;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // This independent app must never replace the hub's cached navigation shell.
  if (url.pathname === '/interface-foundry' || url.pathname.startsWith('/interface-foundry/')) return;

  if (url.pathname === '/release.json') {
    event.respondWith((async () => {
      try { return await cacheResponse(SHELL_CACHE, request, await fetch(request)); }
      catch { return (await caches.match(request, { cacheName: SHELL_CACHE })) || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } }); }
    })());
    return;
  }

  if (url.pathname === '/api/projects') {
    const sequence = ++projectRequestSequence;
    let cacheWrite = Promise.resolve();
    const reply = (async () => {
      try {
        const response = await fetch(request);
        // Keep live responses fast even if an earlier cache write is slow.
        // Validation and server errors are returned directly, never cached.
        cacheWrite = cacheProjectResponse(request, response.clone(), sequence);
        return response;
      } catch {
        const cached = await caches.match(request, { cacheName: PROJECT_CACHE });
        return cached || new Response(JSON.stringify({ error: 'You are offline. Connect to load your projects for the first time.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    })();
    event.respondWith(reply);
    event.waitUntil(reply.then(() => cacheWrite).catch(() => {}));
    return;
  }

  // Mutations, downloads, and every other API call keep their normal network behavior.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return;

  if (request.mode === 'navigate' && url.pathname !== '/local-ai-notices.txt') {
    const sequence = ++shellRequestSequence;
    let snapshot = Promise.resolve();
    const reply = (async () => {
      try {
        const response = await fetch(request);
        if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
          snapshot = cacheShellSnapshot(response.clone(), sequence).catch(() => {});
        }
        return response;
      } catch {
        return (await caches.match('/', { cacheName: SHELL_CACHE })) || Response.error();
      }
    })();
    event.respondWith(reply);
    event.waitUntil(reply.then(() => snapshot).catch(() => {}));
    return;
  }

  if (url.pathname.startsWith('/assets/') || SHELL_FILES.includes(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request, { cacheName: SHELL_CACHE });
      if (cached) return cached;
      return cacheResponse(SHELL_CACHE, request, await fetch(request));
    })());
  }
});
