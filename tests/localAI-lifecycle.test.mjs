import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Exercise the real lifecycle with a small controllable stream instead of downloading model weights.
registerHooks({
  resolve(specifier, context, next) {
    return specifier === '@mlc-ai/web-llm'
      ? { url: 'local-ai:fixture', shortCircuit: true }
      : next(specifier, context);
  },
  load(url, context, next) {
    return url === 'local-ai:fixture'
      ? { format: 'module', source: 'export const CreateWebWorkerMLCEngine = (...args) => globalThis.localAITestFactory(...args);', shortCircuit: true }
      : next(url, context);
  },
});

let fixtureId = 0;
const chunk = content => ({ choices: [{ delta: { content } }] });
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function fixture(t, stream) {
  const previous = new Map(['window', 'navigator', 'Worker', 'localAITestFactory'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const workers = [];
  let interrupts = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { gpu: { requestAdapter: async () => ({ features: { has: () => true } }) } } });
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: class {
    terminated = false;
    constructor() { workers.push(this); }
    addEventListener() {}
    terminate() { this.terminated = true; }
  } });
  globalThis.localAITestFactory = async (_, __, options) => {
    options.initProgressCallback({ progress: .6, text: 'Loading fixture' });
    return { chat: { completions: { create: stream } }, interruptGenerate() { interrupts++; } };
  };
  const local = await import(`../src/lib/localAI.ts?fixture=${fixtureId++}`);
  t.after(() => {
    local.unloadLocalAI();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  await local.loadLocalAI(() => {});
  return { local, workers, interrupts: () => interrupts };
}

test('Stop waits for the old stream to settle before another reply can begin', async t => {
  const gate = deferred();
  let replies = 0;
  const { local, interrupts } = await fixture(t, async function* () {
    replies++;
    yield chunk(replies === 1 ? 'Partial reply' : 'Fresh reply');
    if (replies === 1) { await gate.promise; yield chunk(' ignored after stop'); }
  });
  let finished = false;
  const updates = [];
  const first = local.generateLocalReply([{ role: 'user', content: 'Hello' }], 'Chat', (...args) => updates.push(args)).then(value => { finished = true; return value; });
  await tick();
  local.stopLocalReply();
  await tick();
  assert.equal(interrupts(), 1);
  assert.equal(finished, false, 'Stop must not advertise a free engine while its previous stream is active');
  assert.equal(local.getLocalAIState().busy, true, 'Other workspaces must wait for the old stream');
  await assert.rejects(local.generateLocalReply([{ role: 'user', content: 'Next' }], 'Chat', () => {}), /already replying/);
  gate.resolve();
  assert.equal(await first, 'Partial reply');
  assert.deepEqual(updates.at(-1), ['Partial reply', 'stopped']);
  assert.equal(local.getLocalAIState().busy, false);
  assert.equal(await local.generateLocalReply([{ role: 'user', content: 'Next' }], 'Chat', () => {}), 'Fresh reply');
});

test('The transcript receives a length-limit marker without changing the generated text', async t => {
  const { local } = await fixture(t, async function* () {
    yield chunk('Part of an answer');
    yield { choices: [{ delta: {}, finish_reason: 'length' }] };
  });
  const updates = [];
  const answer = await local.generateLocalReply([{ role: 'user', content: 'Hello' }], 'Chat', (...args) => updates.push(args));
  assert.equal(answer, 'Part of an answer');
  assert.deepEqual(updates.at(-1), [answer, 'limit']);
  assert.equal(local.getLocalAIState().status, 'ready');
});

test('A stalled Stop releases the worker and asks for a model reload', async t => {
  const gate = deferred();
  const { local, workers } = await fixture(t, async function* () { yield chunk('Partial'); await gate.promise; });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = local.generateLocalReply([{ role: 'user', content: 'Hello' }], 'Chat', () => {});
  await tick();
  local.stopLocalReply();
  const rejection = assert.rejects(pending, /could not stop cleanly/);
  t.mock.timers.tick(3000);
  await rejection;
  assert.equal(workers[0].terminated, true);
  assert.equal(local.getLocalAIState().status, 'idle');
  gate.resolve();
});

test('Shared workspaces keep a loaded model until the last workspace leaves', async t => {
  const { local, workers } = await fixture(t, async function* () { yield chunk('Reply'); });
  const states = [];
  const first = local.subscribeLocalAI(state => states.push(state.status));
  const second = local.subscribeLocalAI(() => {});
  assert.equal(states.at(-1), 'ready');
  first();
  assert.equal(workers[0].terminated, false, 'Leaving one workspace must preserve the other workspace model');
  second();
  assert.equal(workers[0].terminated, true);
  assert.equal(local.getLocalAIState().status, 'idle');
});

test('Unloading and reloading isolate late old output from a new conversation', async t => {
  const oldGate = deferred(), newGate = deferred();
  t.after(() => { oldGate.resolve(); newGate.resolve(); });
  const { local, workers } = await fixture(t, async function* (request) {
    if (request.messages.at(-1).content === 'Old question') {
      yield chunk('Old partial'); await oldGate.promise; yield chunk(' stale output');
    } else {
      yield chunk('New partial'); await newGate.promise; yield chunk(' complete');
    }
  });
  const oldUpdates = [], newUpdates = [];
  const old = local.generateLocalReply([{ role: 'user', content: 'Old question' }], 'Chat', text => oldUpdates.push(text));
  const cancelled = assert.rejects(old, { name: 'AbortError' });
  await tick(); local.unloadLocalAI(); await cancelled;
  assert.equal(workers[0].terminated, true);
  await local.loadLocalAI(() => {});
  const fresh = local.generateLocalReply([{ role: 'user', content: 'New question' }], 'Writing', text => newUpdates.push(text));
  await tick(); oldGate.resolve(); await tick();
  assert.deepEqual(oldUpdates, ['Old partial'], 'Terminated streams cannot publish late output');
  assert.equal(local.getLocalAIState().busy, true, 'Old cleanup cannot release the new generation');
  assert.equal(workers[1].terminated, false);
  newGate.resolve();
  assert.equal(await fresh, 'New partial complete');
  assert.deepEqual(newUpdates, ['New partial', 'New partial complete']);
  assert.equal(local.getLocalAIState().busy, false);
});

test('Cancelled model loading cannot overwrite a newer load progress or worker', async t => {
  const { local, workers } = await fixture(t, async function* () { yield chunk('Reply'); });
  local.unloadLocalAI();
  const loads = [];
  globalThis.localAITestFactory = (worker, model, options) => new Promise(resolve => {
    loads.push({ worker, options, resolve: () => resolve({ chat: { completions: { create: async function* () { yield chunk('Ready reply'); } } }, interruptGenerate() {} }) });
  });
  t.after(() => { for (const load of loads) load.resolve(); });
  const first = local.loadLocalAI(() => {});
  const cancelled = assert.rejects(first, { name: 'AbortError' });
  await tick(); assert.equal(loads.length, 1);
  local.unloadLocalAI(); await cancelled;
  const progress = [];
  const second = local.loadLocalAI(value => progress.push(value));
  await tick(); assert.equal(loads.length, 2);
  loads[1].options.initProgressCallback({ progress: .4, text: 'New loading' });
  loads[0].options.initProgressCallback({ progress: .9, text: 'Stale progress' });
  loads[0].resolve(); await tick();
  assert.equal(local.getLocalAIState().status, 'loading');
  assert.equal(local.getLocalAIState().progress, .4);
  assert.equal(workers[1].terminated, true);
  assert.equal(workers[2].terminated, false);
  loads[1].resolve(); await second;
  assert.equal(local.getLocalAIState().status, 'ready');
  assert.deepEqual(progress, [0, .4, 1]);
});

test('The latest prompt is passed in full or rejected before generation, including multibyte text', async t => {
  const requests = [];
  const { local } = await fixture(t, async function* (request) { requests.push(request); yield chunk('Reply'); });
  const fullPrompt = 'A'.repeat(local.LOCAL_AI_INPUT_MAX_BYTES - 18) + ' Critical question';
  await local.generateLocalReply([{ role: 'user', content: fullPrompt }], 'Chat', () => {});
  assert.equal(requests.at(-1).messages.at(-1).content, fullPrompt);
  const emoji = '🚀'.repeat(local.LOCAL_AI_INPUT_MAX_BYTES / 4);
  await local.generateLocalReply([{ role: 'user', content: emoji }], 'Chat', () => {});
  assert.equal(requests.at(-1).messages.at(-1).content, emoji);
  await assert.rejects(local.generateLocalReply([{ role: 'user', content: emoji + '🚀' }], 'Chat', () => {}), /Shorten it/);
  await assert.rejects(local.generateLocalReply([{ role: 'user', content: 'A'.repeat(2000) }], 'Chat', () => {}), /Shorten it/);
  assert.equal(requests.length, 2, 'Oversized prompts must not start inference with silently shortened content');
});
