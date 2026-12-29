import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

// Only the engine is replaced: the mounted chat, recovery, sessions, and controls are real.
const mockId = '\0local-ai-recovery-engine';
const entryId = '\0local-ai-recovery-entry';
const mockEngine = `
let state = { status: 'idle', progress: 0, busy: false };
const subscribers = new Set();
let pending;
const publish = next => { state = { ...state, ...next }; for (const listener of subscribers) listener(state); };
const fixture = window.__localAIRecovery = {
  requests: [], loads: 0, stops: 0, unloads: 0,
  stream(text) { if (!pending) throw new Error('No pending fixture generation'); pending.text = text; pending.onText(text); },
  fail(message, text = '') { if (text) fixture.stream(text); const operation = pending; pending = null; operation.reject(new Error(message)); },
  finish(text) { if (text) fixture.stream(text); const operation = pending; pending = null; operation.resolve(operation.text); },
};
export function getLocalAIState() { return state; }
export function subscribeLocalAI(listener) { subscribers.add(listener); listener(state); return () => subscribers.delete(listener); }
export function getLocalPromptError(text) { return new TextEncoder().encode(text.trim()).length > 1200 ? 'Shorten this fixture prompt.' : null; }
export async function loadLocalAI(progress) { fixture.loads++; publish({ status: 'ready', progress: 1 }); progress(1, 'Fixture ready'); }
export function generateLocalReply(messages, activity, onText) {
  fixture.requests.push({ messages: structuredClone(messages), activity });
  publish({ busy: true });
  return new Promise((resolve, reject) => { pending = { resolve, reject, onText, text: '' }; }).finally(() => publish({ busy: false }));
}
export function stopLocalReply() { fixture.stops++; if (pending) fixture.finish(''); }
export function unloadLocalAI() {
  fixture.unloads++;
  if (pending) { const operation = pending; pending = null; operation.reject(new DOMException('Cancelled', 'AbortError')); }
  publish({ status: 'idle', progress: 0, busy: false });
}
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
  React.useEffect(() => { window.__localAIRecoveryUI = { setActive, setMounted }; }, []);
  return React.createElement('main', null, mounted && React.createElement(LocalAIChat, { active }));
}
createRoot(document.getElementById('root')).render(React.createElement(Fixture));
`;
const root = fileURLToPath(new URL('../', import.meta.url));
const temporaryPrefix = path.join(tmpdir(), 'turbo-ai-recovery-');
const temporary = await mkdtemp(temporaryPrefix);
const vite = await createServer({
  root, configFile: false, cacheDir: path.join(temporary, 'vite'),
  optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'react/jsx-runtime', 'lucide-react'] },
  plugins: [{
    name: 'local-ai-recovery-fixture', enforce: 'pre',
    resolveId(source, importer) {
      if (source === '/__ai-recovery-entry.js') return entryId;
      if (source === '../lib/localAI' && importer?.replaceAll('\\', '/').includes('/src/components/LocalAIChat.tsx')) return mockId;
    },
    load(id) { if (id === mockId) return mockEngine; if (id === entryId) return entry; },
    configureServer(server) {
      server.middlewares.use('/__ai-recovery.html', async (request, response, next) => {
        try {
          const html = await server.transformIndexHtml('/__ai-recovery.html', '<!doctype html><html><head><title>Local AI recovery fixture</title></head><body><div id="root"></div><script type="module" src="/__ai-recovery-entry.js"></script></body></html>');
          response.setHeader('Content-Type', 'text/html'); response.end(html);
        } catch (error) { next(error); }
      });
    },
  }, react()],
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
let browser;
const errors = [], external = [];

async function fixture(origin, previous = []) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    external.push(route.request().url()); return route.abort();
  });
  await context.addInitScript(messages => {
    const key = 'turbo-local-ai-sessions';
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, JSON.stringify({ Chat: { messages, prompt: '' } }));
  }, previous);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/__ai-recovery.html`);
  const prompt = page.getByRole('textbox', { name: 'Your prompt', exact: true });
  await prompt.waitFor();
  const load = async () => {
    await page.getByRole('button', { name: 'Download free model', exact: true }).click();
    await page.getByText('Ready on this device', { exact: true }).waitFor();
  };
  const send = async text => {
    await prompt.fill(text); await prompt.press('Control+Enter');
    await page.getByRole('button', { name: 'Stop reply', exact: true }).waitFor();
  };
  const settled = async () => { await page.getByRole('button', { name: 'Send prompt', exact: true }).waitFor(); };
  return { context, page, prompt, load, send, settled };
}

try {
  await vite.listen();
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const executablePath = process.env.CHROMIUM_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(existsSync);
  browser = await chromium.launch({ executablePath, headless: true });

  const previous = [
    { id: 0, role: 'user', content: 'An earlier question' },
    { id: 1, role: 'assistant', content: 'An earlier answer' },
  ];
  const empty = await fixture(origin, previous);
  try {
    const { page, prompt } = empty;
    await empty.load(); await empty.send('Why is the sky blue?');
    assert.equal(await page.getByRole('button', { name: 'Writing', exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Clear chat', exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Unload model', exact: true }).isDisabled(), true);
    await page.evaluate(() => window.__localAIRecovery.fail('Fixture failed before output'));
    await page.getByRole('alert').filter({ hasText: 'Fixture failed before output' }).waitFor(); await empty.settled();
    assert.equal(await prompt.inputValue(), 'Why is the sky blue?');
    assert.deepEqual(await page.locator('.ai-message p').allTextContents(), previous.map(item => item.content));
    await empty.load();
    await prompt.press('Control+Enter'); await page.getByRole('button', { name: 'Stop reply', exact: true }).waitFor();
    const request = await page.evaluate(() => window.__localAIRecovery.requests.at(-1));
    assert.deepEqual(request.messages, [...previous.map(({ role, content }) => ({ role, content })), { role: 'user', content: 'Why is the sky blue?' }]);
    assert.equal((await page.locator('.ai-message-user p').allTextContents()).filter(text => text === 'Why is the sky blue?').length, 1);
    await page.evaluate(() => window.__localAIRecovery.finish('Air scatters blue light.')); await empty.settled();
    await page.getByRole('button', { name: 'Writing', exact: true }).click();
    assert.equal(await page.locator('.ai-message').count(), 0);
    await page.getByRole('button', { name: 'Chat', exact: true }).click();
    assert.equal(await page.locator('.ai-message').count(), 4, 'Switching activities preserves the recovered conversation');
    await page.getByRole('button', { name: 'Clear chat', exact: true }).click();
    assert.equal(await page.locator('.ai-message').count(), 0); assert.equal(await prompt.inputValue(), '');
  } finally { await empty.context.close(); }

  const partial = await fixture(origin);
  try {
    const { page, prompt } = partial;
    await partial.load(); await partial.send('Explain condensation.');
    await page.evaluate(() => window.__localAIRecovery.fail('Fixture interrupted', 'Water vapor cools and forms'));
    await page.getByRole('alert').filter({ hasText: 'Your partial reply is kept above.' }).waitFor(); await partial.settled();
    assert.equal(await prompt.inputValue(), '');
    assert.deepEqual(await page.locator('.ai-message p').allTextContents(), ['Explain condensation.', 'Water vapor cools and forms']);
    await partial.load(); await partial.send('Please finish the explanation.');
    assert.deepEqual(await page.evaluate(() => window.__localAIRecovery.requests.at(-1).messages), [
      { role: 'user', content: 'Explain condensation.' },
      { role: 'assistant', content: 'Water vapor cools and forms' },
      { role: 'user', content: 'Please finish the explanation.' },
    ]);
    await page.evaluate(() => window.__localAIRecovery.finish('It forms liquid droplets.')); await partial.settled();
  } finally { await partial.context.close(); }

  const reloaded = await fixture(origin, previous);
  try {
    const { page, prompt } = reloaded;
    const question = 'A clear night. '.repeat(72) + 'What is a lunar eclipse?';
    await page.setViewportSize({ width: 640, height: 640 });
    await reloaded.load(); await reloaded.send(question);
    const log = page.getByRole('log', { name: 'Local AI conversation' });
    assert.equal(await log.evaluate(node => node.tabIndex), 0);
    await log.press('Home');
    await page.waitForFunction(() => document.querySelector('.ai-messages').scrollTop === 0);
    await page.getByRole('button', { name: 'Jump to latest reply' }).press('Enter');
    assert.ok(await log.evaluate(node => node === document.activeElement));
    await page.waitForFunction(() => {
      const node = document.querySelector('.ai-messages');
      return node.scrollHeight - node.scrollTop <= node.clientHeight + 1;
    });
    await page.reload();
    assert.equal(await prompt.inputValue(), question, 'Reload before the first word restores an editable draft');
    assert.deepEqual(await page.locator('.ai-message p').allTextContents(), previous.map(item => item.content));
    await reloaded.load(); await reloaded.send(question);
    await page.evaluate(() => window.__localAIRecovery.stream('A lunar eclipse happens when'));
    await page.getByText('A lunar eclipse happens when', { exact: true }).waitFor();
    await page.reload();
    await prompt.waitFor();
    assert.equal(await prompt.inputValue(), '');
    assert.deepEqual(await page.locator('.ai-message p').allTextContents(),
      [...previous.map(item => item.content), question, 'A lunar eclipse happens when']);
    assert.match(await page.locator('.ai-message-assistant strong').last().innerText(), /Interrupted/);
    await reloaded.load();
    await page.getByRole('button', { name: 'Draft a follow-up' }).click();
    assert.match(await prompt.inputValue(), /continue your previous reply/i);
    console.log('PASS reload during processing restores the draft or marks the partial answer as interrupted.');
  } finally { await reloaded.context.close(); }

  const stopped = await fixture(origin);
  try {
    const { page, prompt } = stopped;
    await stopped.load(); await stopped.send('Tell me about stars.');
    await page.evaluate(() => window.__localAIRecovery.stream('Stars shine with their own light.'));
    await page.getByRole('button', { name: 'Stop reply', exact: true }).click(); await stopped.settled();
    assert.equal(await page.getByRole('alert').count(), 0); assert.equal(await prompt.inputValue(), '');
    assert.equal(await page.locator('.ai-message-assistant p').innerText(), 'Stars shine with their own light.');
    assert.equal(await page.evaluate(() => window.__localAIRecovery.stops), 1);
    await stopped.send('And planets?');
    await page.evaluate(() => window.__localAIRecoveryUI.setActive(false)); await stopped.settled();
    assert.equal(await page.getByRole('alert').count(), 0, 'Leaving a workspace cleanly stops without entering error recovery');
    assert.equal(await page.evaluate(() => window.__localAIRecovery.stops), 2);
    await page.evaluate(() => window.__localAIRecoveryUI.setActive(true));
    assert.equal(await prompt.inputValue(), 'And planets?', 'A clean stop before the first word should restore the question');
    assert.deepEqual(await page.locator('.ai-message p').allTextContents(), ['Tell me about stars.', 'Stars shine with their own light.']);
    await stopped.send('One more question');
    await page.evaluate(() => window.__localAIRecoveryUI.setMounted(false));
    await prompt.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.__localAIRecovery.stops), 3, 'Unmount still invokes the existing cancellation guard');
  } finally { await stopped.context.close(); }

  assert.deepEqual(errors, [], 'Mounted LocalAIChat creates no browser errors');
  assert.deepEqual(external, [], 'Recovery tests make no model, provider, or other external requests');
  console.log('PASS mounted local AI: empty failure/reload/retry once, partial recovery/follow-up, activity persistence, clear, busy controls, clean Stop, visibility and unmount guards; no model downloads.');
} finally {
  await browser?.close(); await vite.close();
  if (!temporary.startsWith(temporaryPrefix)) throw new Error('Unexpected recovery fixture directory');
  const cleanupTarget = path.resolve(temporary);
  if (path.dirname(cleanupTarget) !== path.resolve(tmpdir()) || !path.basename(cleanupTarget).startsWith('turbo-ai-recovery-')) throw new Error('Unexpected fixture cleanup directory');
  await rm(cleanupTarget, { recursive: true, force: true });
}
