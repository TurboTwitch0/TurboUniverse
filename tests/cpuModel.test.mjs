import test from 'node:test';
import assert from 'node:assert/strict';
import { CPU_MODEL_BYTES, CPU_PART_COUNT, readCPUModel, removeCPUModel, savedCPUParts } from '../src/lib/cpuModel.ts';
import { canUseCPU, checkGraphics } from '../src/lib/localAISupport.ts';

function override(t, name, value) {
  const before = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, name, before);
    else delete globalThis[name];
  });
}

const signal = new AbortController().signal;
const report = () => {};

test('WebGPU checks distinguish missing adapters, fallback precision and timeouts', async t => {
  const options = { isSecureContext: true };
  override(t, 'window', options);
  const gpu = { requestAdapter: async () => null };
  override(t, 'navigator', { gpu });
  assert.equal(await checkGraphics(), 'unavailable');
  gpu.requestAdapter = async () => ({ features: new Set([]) });
  assert.equal(await checkGraphics(), 'f32');
  gpu.requestAdapter = async () => ({ features: new Set(['shader-f16']) });
  assert.equal(await checkGraphics(), 'f16');
  options.isSecureContext = false;
  assert.equal(await checkGraphics(), 'unsupported');
  assert.equal(canUseCPU(), false);
  options.isSecureContext = true;
  gpu.requestAdapter = () => new Promise(() => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = checkGraphics();
  t.mock.timers.tick(4000);
  assert.equal(await pending, 'unavailable');
});

test('CPU mode works without WebGPU and checks WebAssembly SIMD, worker support and secure context', t => {
  override(t, 'window', { isSecureContext: true });
  override(t, 'navigator', {});
  override(t, 'Worker', class {});
  assert.equal(canUseCPU(), true);
  override(t, 'WebAssembly', { validate: () => false });
  assert.equal(canUseCPU(), false);
});

test('Opening storage, an invalid file, and an incomplete saved load cannot start a download', async t => {
  const visited = [];
  override(t, 'fetch', async url => { visited.push(url); throw new Error('Unexpected network'); });
  override(t, 'caches', { has: async () => false, open: async () => { throw new Error('No storage'); } });
  assert.equal(CPU_MODEL_BYTES, 396705472);
  assert.equal(CPU_PART_COUNT, 5);
  assert.equal(await savedCPUParts(), 0);
  await assert.rejects(readCPUModel(new Blob(['GGUF']), signal, report), /different size/);
  await assert.rejects(readCPUModel('saved', signal, report), /incomplete/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(readCPUModel('download', controller.signal, report), { name: 'AbortError' });
  assert.deepEqual(visited, []);
});

test('A damaged cached part is removed without silently repairing online or clearing other caches', async t => {
  override(t, 'location', { origin: 'https://example.test' });
  const deleted = [];
  const cache = {
    match: async () => new Response('bad saved part'),
    delete: async key => { deleted.push(key); },
  };
  override(t, 'caches', { open: async () => cache, delete: async name => { deleted.push(name); } });
  override(t, 'fetch', () => { throw new Error('Network should not be used'); });
  await assert.rejects(readCPUModel('saved', signal, report), /incomplete or damaged/);
  await removeCPUModel();
  assert.equal(deleted.length, 2);
  assert.match(deleted[0], /^https:\/\/example\.test\/\.models\/[a-f0-9]{64}$/);
  assert.match(deleted[1], /^turbouniverse-model-qwen3/);
});

test('A corrupt response never enters storage, and requests omit credentials, referrers and HTTP cache', async t => {
  const requests = [], writes = [];
  override(t, 'location', { origin: 'https://example.test' });
  override(t, 'caches', { open: async () => ({ match: async () => undefined, put: (...args) => writes.push(args) }) });
  override(t, 'fetch', async (url, options) => { requests.push({ url, options }); return new Response('invalid data'); });
  await assert.rejects(readCPUModel('download', signal, report), /verify part 1 of 5/);
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /^https:\/\/registry\.npmjs\.org\/tripilot-model-qwen-part-1\//);
  assert.deepEqual(requests[0].options, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  assert.deepEqual(writes, []);
});

test('A cancelled download is aborted at its source, even with storage disabled', async t => {
  const controller = new AbortController();
  override(t, 'caches', undefined);
  assert.equal(await savedCPUParts(), null);
  const progress = [];
  override(t, 'fetch', async (url, options) => {
    assert.equal(options.signal, controller.signal);
    controller.abort();
    throw controller.signal.reason;
  });
  await assert.rejects(readCPUModel('download', controller.signal, value => progress.push(value)), { name: 'AbortError' });
  assert.deepEqual(progress, [0, 0]);
});

test('A blocked download is cancellable and removal cannot erase a different tab’s work', async t => {
  const calls = [], notices = [];
  override(t, 'navigator', { locks: {
    request: (name, options, work) => {
      calls.push(name);
      if (options.ifAvailable) return work(null);
      return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)));
    },
  } });
  override(t, 'caches', { delete: () => assert.fail('Cannot remove an active download') });
  override(t, 'fetch', () => assert.fail('Cannot fetch while another tab holds the lock'));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const queued = readCPUModel('download', controller.signal, (_, text) => notices.push(text));
  t.mock.timers.tick(250);
  assert.deepEqual(notices, ['Waiting for another tab']);
  assert.equal(await removeCPUModel(), false);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
  controller.abort();
  await assert.rejects(queued, { name: 'AbortError' });
});

test('A denied lock leaves downloads available and a failed transfer is never retried automatically', async t => {
  let attempts = 0;
  const locks = { request: async () => { throw new DOMException('Denied', 'SecurityError'); } };
  override(t, 'navigator', { locks });
  override(t, 'caches', undefined);
  override(t, 'fetch', async () => { attempts++; throw new Error('Network failure'); });
  await assert.rejects(readCPUModel('download', signal, report), /verify part 1/);
  assert.equal(attempts, 1);
  locks.request = async (name, options, work) => work({ name });
  await assert.rejects(readCPUModel('download', signal, report), /verify part 1/);
  assert.equal(attempts, 2);
});
