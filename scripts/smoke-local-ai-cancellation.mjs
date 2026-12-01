import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

// Deferred engine operations expose timing at the real component boundary.
// forceText deliberately exceeds real-engine guarantees to test stale UI guards.
const mockId = '\0local-ai-cancellation-engine';
const entryId = '\0local-ai-cancellation-entry';
const mockEngine = `
let state = { status: 'idle', progress: 0, busy: false };
const listeners = new Set();
let current;
const publish = next => { state = { ...state, ...next }; for (const listener of listeners) listener(state); };
const fixture = window.__localAICancellation = {
  operations: [], requests: [], stops: 0, unloads: 0,
  stream(index, text) {
    const operation = fixture.operations[index];
    if (operation.stopped || operation.settled) return;
    operation.text = text; operation.onText(text);
  },
  forceText(index, text) { fixture.operations[index].onText(text); },
  finish(index) { const operation = fixture.operations[index]; operation.settled = true; operation.resolve(operation.text); },
  fail(index, message) {
    const operation = fixture.operations[index]; operation.settled = true;
    // Models an engine release/stop-timeout rejection, not a clean stopped stream.
    if (current === operation) publish({ status: 'idle' });
    operation.reject(new Error(message));
  },
};
export function getLocalAIState() { return state; }
export function subscribeLocalAI(listener) { listeners.add(listener); listener(state); return () => listeners.delete(listener); }
export function getLocalPromptError(text) { return new TextEncoder().encode(text.trim()).length > 1200 ? 'Shorten this fixture prompt.' : null; }
export async function loadLocalAI(progress) { publish({ status: 'ready', progress: 1 }); progress(1, 'Fixture ready'); }
export function generateLocalReply(messages, activity, onText) {
  fixture.requests.push({ messages: structuredClone(messages), activity });
  publish({ busy: true });
  let operation;
  const pending = new Promise((resolve, reject) => { operation = { resolve, reject, onText, text: '', stopped: false, settled: false }; });
  current = operation; fixture.operations.push(operation);
  return pending.finally(() => { if (current === operation) { current = null; publish({ busy: false }); } });
}
export function stopLocalReply() { fixture.stops++; if (current) current.stopped = true; }
export function unloadLocalAI() { fixture.unloads++; if (current) { current.stopped = true; current = null; } publish({ status: 'idle', busy: false, progress: 0 }); }
`;
const entry = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import LocalAIChat from '/src/components/LocalAIChat.tsx';
import '/src/styles.css';
import '/src/themes.css';
function Fixture() {
  const [active, setActive] = React.useState(true);
  const [mounted, setMounted] = React.useState(true);
  const [initialPrompt, setPrompt] = React.useState('');
  const [starterRequest, setRequest] = React.useState(0);
  React.useEffect(() => {
    window.__localAICancellationUI = {
      setActive, setMounted,
      starter(text) { setPrompt(text); setRequest(value => value + 1); },
    };
  }, []);
  return React.createElement('main', null, mounted && React.createElement(LocalAIChat, { active, initialPrompt, starterRequest }));
}
createRoot(document.getElementById('root')).render(React.createElement(Fixture));
`;
const root = fileURLToPath(new URL('../', import.meta.url));
const temporaryParent = path.resolve(tmpdir());
const temporary = await mkdtemp(path.join(temporaryParent, 'turbo-ai-cancellation-'));
const vite = await createServer({
  root, configFile: false, cacheDir: path.join(temporary, 'vite'),
  optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'react/jsx-runtime', 'lucide-react'] },
  plugins: [{
    name: 'local-ai-cancellation-fixture', enforce: 'pre',
    resolveId(source, importer) {
      if (source === '/__ai-cancellation-entry.js') return entryId;
      if (source === '../lib/localAI' && importer?.replaceAll('\\', '/').includes('/src/components/LocalAIChat.tsx')) return mockId;
    },
    load(id) { if (id === mockId) return mockEngine; if (id === entryId) return entry; },
    configureServer(server) {
      server.middlewares.use('/__ai-cancellation.html', async (request, response, next) => {
        try {
          response.setHeader('Content-Type', 'text/html');
          response.end(await server.transformIndexHtml('/__ai-cancellation.html', '<!doctype html><html><head><title>Local AI cancellation fixture</title></head><body><div id="root"></div><script type="module" src="/__ai-cancellation-entry.js"></script></body></html>'));
        } catch (error) { next(error); }
      });
    },
  }, react()], server: { host: '127.0.0.1', port: 0, hmr: false },
});
let browser;
const errors = [], external = [];

async function fixture(origin) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    external.push(route.request().url()); return route.abort();
  });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/__ai-cancellation.html`);
  const prompt = page.getByRole('textbox', { name: 'Your prompt', exact: true }); await prompt.waitFor();
  const load = async () => {
    await page.getByRole('button', { name: 'Download free model', exact: true }).click();
    await page.getByText('Ready on this device', { exact: true }).waitFor();
  };
  const send = async text => {
    await prompt.fill(text); await prompt.press('Control+Enter');
    await page.getByRole('button', { name: 'Stop reply', exact: true }).waitFor();
  };
  const settled = () => page.getByRole('button', { name: 'Send prompt', exact: true }).waitFor();
  const flush = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return { context, page, prompt, load, send, settled, flush };
}

try {
  await vite.listen();
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const executablePath = process.env.CHROMIUM_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(existsSync);
  browser = await chromium.launch({ executablePath, headless: true });

  const stop = await fixture(origin);
  try {
    const { page, prompt } = stop;
    await stop.load(); await stop.send('An old question');
    await page.evaluate(() => window.__localAICancellation.stream(0, 'A useful partial answer'));
    await page.getByRole('button', { name: 'Stop reply', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Stopping reply…', exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('log').getAttribute('aria-busy'), 'true');
    assert.equal(await prompt.isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Writing', exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Clear chat', exact: true }).isDisabled(), true);
    await page.evaluate(() => window.__localAICancellation.stream(0, 'Ignored because the real engine filters stopped chunks'));
    assert.equal(await page.locator('.ai-message-assistant p').innerText(), 'A useful partial answer');
    await page.evaluate(() => window.__localAICancellation.finish(0)); await stop.settled();
    assert.equal(await page.getByRole('alert').count(), 0); assert.equal(await prompt.inputValue(), '');
    await page.getByRole('button', { name: 'Writing', exact: true }).click(); await prompt.fill('A new activity draft');
    await page.evaluate(() => window.__localAICancellation.forceText(0, 'Synthetic stale text after settlement')); await stop.flush();
    assert.equal(await page.locator('.ai-message').count(), 0); assert.equal(await prompt.inputValue(), 'A new activity draft');
    await page.getByRole('button', { name: 'Chat', exact: true }).click();
    assert.equal(await page.locator('.ai-message-assistant p').innerText(), 'A useful partial answer');
    await page.getByRole('button', { name: 'Clear chat', exact: true }).click();
    await page.evaluate(() => window.__localAICancellation.forceText(0, 'Synthetic stale text after Clear')); await stop.flush();
    assert.equal(await page.locator('.ai-message').count(), 0);
    console.log('PASS delayed clean Stop keeps controls busy, ignores stopped chunks, and preserves later activity drafts/Clear');
  } finally { await stop.context.close(); }

  const remount = await fixture(origin);
  try {
    const { page, prompt } = remount;
    await remount.load(); await remount.send('Old instance question');
    await page.evaluate(() => window.__localAICancellationUI.setMounted(false)); await prompt.waitFor({ state: 'hidden' });
    await page.evaluate(() => window.__localAICancellationUI.setMounted(true)); await prompt.waitFor();
    await prompt.fill('New instance draft');
    await page.evaluate(() => {
      window.__localAICancellation.forceText(0, 'Late old-instance text');
      window.__localAICancellation.fail(0, 'Late old-instance rejection');
    }); await remount.flush();
    assert.equal(await prompt.inputValue(), 'New instance draft'); assert.equal(await page.getByRole('alert').count(), 0);
    assert.equal(await page.locator('.ai-message-assistant p').filter({ hasText: 'Late old-instance text' }).count(), 0);
    console.log('PASS unmount/remount prevents old rejection and forced callback from overwriting new instance draft');
  } finally { await remount.context.close(); }

  const cleared = await fixture(origin);
  try {
    const { page, prompt } = cleared;
    await cleared.load(); await cleared.send('Old instance pending before Clear');
    await page.evaluate(() => window.__localAICancellationUI.setMounted(false));
    await prompt.waitFor({ state: 'hidden' });
    await page.evaluate(() => window.__localAICancellationUI.setMounted(true)); await prompt.waitFor();
    await prompt.fill('A new draft intentionally cleared');
    const clear = page.getByRole('button', { name: 'Clear chat', exact: true });
    assert.equal(await clear.isEnabled(), true, 'The new instance allows clearing its own conversation while the old instance settles');
    await clear.click();
    await page.evaluate(() => {
      window.__localAICancellation.forceText(0, 'Late old text after intentional Clear');
      window.__localAICancellation.fail(0, 'Late old rejection after intentional Clear');
    }); await cleared.flush();
    assert.equal(await prompt.inputValue(), '');
    assert.equal(await page.locator('.ai-message').count(), 0);
    assert.equal(await page.getByRole('alert').count(), 0);
    await page.waitForFunction(() => {
      const chat = JSON.parse(sessionStorage.getItem('turbo-local-ai-sessions') || '{}').Chat;
      return chat?.prompt === '' && chat?.messages?.length === 0;
    });
    await page.reload(); await prompt.waitFor();
    assert.equal(await prompt.inputValue(), '', 'Cleared draft stays blank after tab recovery');
    assert.equal(await page.locator('.ai-message').count(), 0, 'Cleared conversation stays empty after tab recovery');
    assert.equal(await page.getByRole('alert').count(), 0);
    console.log('PASS real enabled Clear after remount survives late old callback/rejection, saved session, and reload');
  } finally { await cleared.context.close(); }

  const overwrittenDrafts = [];
  for (const scenario of [
    { partial: '', starter: 'A newly requested starter prompt', label: 'empty-stop-error-new-starter' },
    { partial: 'A partial answer kept for the old question', starter: 'A newly requested starter prompt', label: 'partial-stop-error-new-starter' },
    { partial: 'A partial answer kept for the old question', starter: 'The old question', label: 'partial-stop-error-renewed-same-starter' },
  ]) {
    const { partial, starter: nextStarter, label } = scenario;
    const starter = await fixture(origin);
    try {
      const { page, prompt } = starter;
      if (nextStarter === 'The old question') {
        await page.evaluate(text => window.__localAICancellationUI.starter(text), nextStarter);
        await starter.flush();
      }
      await starter.load(); await starter.send('The old question');
      if (partial) await page.evaluate(text => window.__localAICancellation.stream(0, text), partial);
      await page.evaluate(() => window.__localAICancellationUI.setActive(false));
      await page.getByRole('button', { name: 'Stopping reply…', exact: true }).waitFor();
      await page.evaluate(text => {
        window.__localAICancellationUI.setActive(true);
        window.__localAICancellationUI.starter(text);
      }, nextStarter);
      await starter.flush();
      assert.equal(await prompt.inputValue(), nextStarter);
      await page.evaluate(() => window.__localAICancellation.fail(0, 'The local model could not stop cleanly. Reload it to continue.'));
      await page.getByRole('alert').waitFor(); await starter.settled();
      const actual = await prompt.inputValue();
      assert.deepEqual(await page.locator('.ai-message p').allTextContents(), partial ? ['The old question', partial] : [], 'The old attempt still receives correct transcript recovery');
      console.log(JSON.stringify({ scenario: label, expectedDraft: nextStarter, actualDraft: actual }));
      if (actual !== nextStarter) overwrittenDrafts.push({ scenario: label, actualDraft: actual });
      else {
        await starter.load();
        await prompt.press('Control+Enter');
        await page.getByRole('button', { name: 'Stop reply', exact: true }).waitFor();
        assert.deepEqual(await page.evaluate(() => window.__localAICancellation.requests.at(-1).messages), [
          ...(partial ? [{ role: 'user', content: 'The old question' }, { role: 'assistant', content: partial }] : []),
          { role: 'user', content: nextStarter },
        ], 'Reload sends the preserved newer starter once after the recovered transcript');
        await page.evaluate(() => {
          window.__localAICancellation.stream(1, 'A fresh answer to the preserved starter');
          window.__localAICancellation.finish(1);
        });
        await starter.settled();
        assert.equal(await prompt.inputValue(), '');
        assert.equal(await page.getByRole('alert').count(), 0);
      }
    } finally { await starter.context.close(); }
  }
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  assert.deepEqual(overwrittenDrafts, [], 'An older attempt error must preserve a newer initialPrompt/starterRequest draft');
  console.log('PASS cancellation fixtures made no model/provider/external requests and no browser errors');
} finally {
  await browser?.close(); await vite.close();
  const resolved = path.resolve(temporary);
  if (path.dirname(resolved) !== temporaryParent || !path.basename(resolved).startsWith('turbo-ai-cancellation-')) throw new Error('Unexpected cancellation fixture directory');
  await rm(resolved, { recursive: true, force: true });
}
