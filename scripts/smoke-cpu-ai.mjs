// Opt-in integration test: use a supplied GGUF or explicitly exercise the public download (~400 MB).
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { chromium } from 'playwright';
import { createVercelApp } from '../api/index.mjs';
import { CPU_MODEL_BYTES, CPU_PART_COUNT } from '../src/lib/cpuModel.ts';

const localFile = process.env.CPU_MODEL_PATH;
const screenshots = process.env.CPU_AI_SCREENSHOTS;
const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const app = express();
const api = createVercelApp({ blobToken: '', adminKey: '' });
const workerSource = await readFile('dist/sw.js', 'utf8');
let upgraded = false;
app.get('/sw.js', (_, res) => {
  const updated = workerSource.replace(/const VERSION = '([^']+)'/, "const VERSION = '$1-upgrade'");
  res.type('js').set('Cache-Control', 'no-cache').send(upgraded ? updated : workerSource);
});
app.use((req, res, next) => req.path.startsWith('/api/') ? api(req, res, next) : next());
app.use(express.static('dist'));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser, page;
const errors = [];
const requests = [];
const downloads = () => requests.filter(url => url.startsWith('https://registry.npmjs.org/'));
const button = name => page.getByRole('button', { name, exact: true });
const prompt = () => page.getByRole('textbox', { name: 'Your prompt', exact: true });
const panel = () => page.locator('.ai-model-panel:visible');
const current = () => page.locator('.ai-local-section:visible');
const log = () => page.getByRole('log', { name: 'Local AI conversation' });

async function capture(name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: path.join(screenshots, name + '.png'), animations: 'disabled' });
}

async function ready() {
  await panel().getByText('Ready on this device', { exact: true }).or(panel().getByRole('alert')).waitFor({ timeout: 330_000 });
  assert.equal(await panel().getByRole('alert').count(), 0, await panel().innerText());
  assert.match(await panel().innerText(), /Qwen3.*CPU/);
}

async function ask(question, expected, timeout = 120_000) {
  const before = requests.length;
  const count = await log().locator('.ai-message-assistant').count();
  await prompt().fill(question);
  await prompt().press('Control+Enter');
  await button('Stop reply').waitFor();
  await button('Send prompt').waitFor({ timeout });
  assert.equal(await panel().getByRole('alert').count(), 0, await panel().innerText());
  const reply = log().locator('.ai-message-assistant').nth(count);
  assert.match(await reply.locator('strong').innerText(), /Qwen3/);
  const text = await reply.locator('p').innerText();
  assert.doesNotMatch(text, /<\/?think>/i, 'Only the answer should be displayed');
  assert.match(text, expected);
  assert.deepEqual(requests.slice(before), [], 'No requests while generating a reply');
  console.log('PASS real CPU reply', JSON.stringify({ question: question.length > 100 ? question.length + ' characters' : question, text }));
  return text;
}

try {
  browser = await chromium.launch({ headless: true, executablePath });
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  context.on('request', request => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
    if (request.method() !== 'GET') errors.push('Unexpected ' + request.method() + ' to ' + request.url());
  });
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/#chromebooks');
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 45_000 });
  await button('Check this browser').click();
  await button('Check this browser again').waitFor();
  await button('CPU').click();
  await prompt().fill('A Chromebook draft');
  await button('AI studio').click();
  await button('CPU').click();
  await page.waitForLoadState('networkidle');
  assert.deepEqual(requests.filter(url => !url.startsWith(origin + '/') || /\.wasm$|cpuEngine-|local-ai\.worker/.test(url)), [],
    'No external requests or inference assets during navigation, preflight or drafting');
  await current().locator('.ai-starters button').click();
  assert.match(await prompt().inputValue(), /sky is blue/);
  assert.equal(await button('Send prompt').isDisabled(), true);
  await button('WebGPU').click();
  await prompt().fill('🚀'.repeat(301));
  await current().getByText(/Shorten it/).waitFor();
  assert.match(await current().locator('.ai-compose-actions').innerText(), /1204 \/ 1,200 bytes/);
  await button('CPU').click();
  await prompt().fill('Keep this draft');
  const file = current().locator('input[type=file]');
  await file.setInputFiles({ name: 'wrong.gguf', mimeType: 'application/octet-stream', buffer: Buffer.from('GGUF') });
  await panel().getByRole('alert').filter({ hasText: 'different size' }).waitFor();
  assert.equal(await prompt().inputValue(), 'Keep this draft');
  assert.equal(downloads().length, 0);
  console.log('PASS opt-in, browser check, editable starter, UTF-8 limit, rejected file and draft recovery');

  if (localFile) {
    await file.setInputFiles(path.resolve(localFile));
  } else {
    await button('Download free model').click();
    await panel().getByText(/Downloading part 2/).or(panel().getByRole('alert')).waitFor({ timeout: 310_000 });
    assert.equal(await panel().getByRole('alert').count(), 0, await panel().innerText());
    await button('Cancel download').click();
    await button('Resume download').waitFor();
    assert.equal(await prompt().inputValue(), 'Keep this draft');
    await page.reload();
    await button('Resume download').click();
  }
  await ready();
  if (localFile) {
    assert.deepEqual(downloads(), []);
    assert.equal(await page.evaluate(async () => (await caches.keys()).some(key => key.startsWith('turbouniverse-model-'))), false);
  } else {
    const parts = downloads().map(url => url.match(/tripilot-model-qwen-part-(\d)\//)?.[1]);
    assert.equal(new Set(parts).size, CPU_PART_COUNT);
    assert.equal(parts.filter(part => part === '1').length, 1, 'A verified part must not be fetched again after cancelling');
    const storedBytes = await page.evaluate(async () => {
      const name = (await caches.keys()).find(key => key.startsWith('turbouniverse-model-'));
      const responses = await (await caches.open(name)).matchAll();
      const sizes = await Promise.all(responses.map(async response => (await response.blob()).size));
      return sizes.reduce((sum, size) => sum + size, 0);
    });
    assert.equal(storedBytes, CPU_MODEL_BYTES);
    console.log('PASS real download, cancellation, partial cache reuse across reload and all five verified parts');

    upgraded = true;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.waitForFunction(async () => {
      const shells = (await caches.keys()).filter(key => key.startsWith('turbo-universe-shell-'));
      return shells.length === 1 && shells[0].endsWith('-upgrade');
    }, null, { timeout: 45_000 });
    assert.equal(downloads().length, parts.length, 'The upgrade must not re-download model parts');
    console.log('PASS worker upgrade retained the optional runtime and saved model');
  }
  assert.equal(await prompt().inputValue(), 'Keep this draft');
  const external = requests.filter(url => !url.startsWith(origin + '/'));
  assert.deepEqual(external, downloads());
  assert.equal(new Set(requests.filter(url => url.endsWith('.wasm'))).size, 1, 'Load only the selected WASM build');
  await context.setOffline(true);
  const longDraft = ' tree'.repeat(1000);
  await prompt().fill(longDraft);
  await current().getByText(/1000 \/ 1,400 tokens/).waitFor();
  await current().getByText(/Long prompts can take several minutes/).waitFor();
  assert.equal(await prompt().getAttribute('aria-invalid'), 'false');
  assert.equal(await button('Send prompt').isEnabled(), true);
  await button('Writing').click();
  await button('Chat').click();
  assert.equal(await prompt().inputValue(), longDraft);
  await prompt().fill(' cat'.repeat(1450));
  await current().getByText(/exceeds 1,400 tokens/).waitFor();
  assert.equal(await button('Send prompt').isDisabled(), true);
  await prompt().press('Control+Enter');
  assert.equal(await log().locator('article').count(), 0);
  console.log('PASS real tokenizer, 5,000-character draft, over-budget guard and no truncated message');
  const thinking = page.getByRole('checkbox', { name: 'Think before replying' });
  assert.ok(await thinking.isChecked());
  const early = longDraft;
  await prompt().fill(early);
  await button('Send prompt').click();
  await log().getByText(/^Reading prompt… [1-9]\d?%$/).waitFor();
  await button('Stop reply').click();
  await button('Send prompt').waitFor();
  assert.equal(await prompt().inputValue(), early, 'An early Stop restores the question for editing');
  assert.equal(await log().locator('article').count(), 0);
  await ready();
  console.log('PASS stop before first output preserves the draft and leaves the model loaded');
  if (process.env.CPU_AI_FULL_CONTEXT === '1') {
    // This exact draft fills the input budget for the pinned Qwen3 tokenizer.
    const full = 'The sky is clear. Birds fly over the pond. We walk back home. '.repeat(80) + ' tree'.repeat(100)
      + ' The last card is orange. What color is the last card? Answer with just the color.';
    await prompt().fill(full);
    await current().getByText(/1400 \/ 1,400 tokens/).waitFor();
    assert.ok(await button('Send prompt').isEnabled());
    const started = Date.now();
    await ask(full, /orange/i, 1_200_000);
    assert.equal(await log().locator('.ai-message-user p').textContent(), full);
    console.log('PASS full input budget, including the detail in the final line, in', Date.now() - started, 'ms');
    await button('Clear chat').click();
  }
  const question = 'What is the capital of France? Reply with only the city name.';
  const answer = await ask(question, /Paris/i);
  await capture('cpu-chat');
  const [download] = await Promise.all([page.waitForEvent('download'), button('Save chat as text').click()]);
  const transcript = await readFile(await download.path(), 'utf8');
  assert.ok(transcript.includes(question) && transcript.includes(answer) && transcript.includes('Qwen3'));
  await button('Studying').click();
  assert.equal(await thinking.isChecked(), false);
  await thinking.check();
  await thinking.uncheck();
  assert.equal(await thinking.isChecked(), false);
  await button('Expand chat').click();
  await prompt().fill('Tell a long story about a cat on the moon.');
  await button('Send prompt').click();
  await log().locator('.ai-message-assistant p').filter({ hasNotText: /^(Thinking…|Reading prompt…)/ }).waitFor({ timeout: 90_000 });
  await button('Stop reply').click();
  await button('Send prompt').waitFor();
  assert.ok((await log().locator('.ai-message-assistant p').innerText()).length > 0);
  await button('Exit expanded chat').click();
  assert.equal(await log().locator('.ai-message-assistant p').count(), 1);
  assert.match(await log().locator('.ai-message-assistant strong').innerText(), /Stopped/);
  await button('Draft a follow-up').click();
  assert.match(await prompt().inputValue(), /continue your previous reply/i);
  assert.equal(await log().locator('.ai-message-user').count(), 1, 'The follow-up remains editable until sent');
  await button('Chat').click();
  assert.equal(await log().locator('.ai-message-assistant p').innerText(), answer);
  assert.ok(await thinking.isChecked(), 'The speed preference belongs to the activity');
  await button('AI (Chromebooks)').click();
  await ready();
  assert.equal(await prompt().inputValue(), 'A Chromebook draft');
  await ask('What is the capital of Canada? Reply with the city only.', /Ottawa/i);
  await prompt().fill('0.1 + 0.2');
  await button('Calculate').click();
  assert.equal(await log().locator('.ai-message-assistant strong').last().innerText(), 'Local calculator');
  assert.equal(await log().locator('.ai-message-assistant p').last().innerText(), '0.3');
  await button('AI studio').click();
  await ready();
  await button('Unload model').click();
  assert.equal(await button('Send prompt').isDisabled(), true);
  console.log('PASS offline generation, export, stop, reuse across pages, separate chats and unload');
  if (!localFile) {
    await page.reload();
    await button('Load saved model').click();
    await ready();
    assert.match(await log().locator('.ai-message-assistant strong').innerText(), /Qwen3/);
    await button('Clear chat').click();
    await ask('What is the capital of Japan? Answer with the city name only.', /Tokyo/i);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    await capture('cpu-mobile');
    await page.setViewportSize({ width: 320, height: 760 });
    assert.ok(await current().evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth));
    await button('Unload model').click();
    await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys()).find(key => key.startsWith('turbouniverse-model-')));
      await cache.put((await cache.keys()).at(-1), new Response('damaged'));
    });
    await button('Load saved model').click();
    await panel().getByRole('alert').filter({ hasText: 'incomplete or damaged' }).waitFor();
    await button('Resume download').waitFor();
    assert.deepEqual(downloads(), external, 'Loading a saved model must never silently replace a damaged part online');
    await context.setOffline(false);
    await button('Resume download').click();
    await ready();
    assert.equal(downloads().length, external.length + 1, 'Repair should fetch just the damaged part');
    assert.match(downloads().at(-1), /qwen-part-5/);
    external.push(downloads().at(-1));
    await button('Unload model').click();
    await panel().locator('summary').click();
    await button('Remove saved model').click();
    await button('Download free model').waitFor();
    assert.equal(await page.evaluate(async () => (await caches.keys()).some(key => key.startsWith('turbouniverse-model-'))), false);
    assert.match(await log().locator('.ai-message-assistant p').innerText(), /Tokyo/i);
    console.log('PASS offline reload, cached model, reloaded transcript, 320px layout, single-part repair and targeted removal');
  }
  assert.deepEqual(requests.filter(url => !url.startsWith(origin + '/')), external);
  assert.deepEqual(errors, []);
} catch (error) {
  if (page) {
    console.error('Model panel', await panel().allTextContents().catch(() => []), errors);
    console.error('Composer', await current().locator('.ai-compose-actions, .ai-prompt-limit').allTextContents().catch(() => []));
    await capture('cpu-error').catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  server.close();
}
