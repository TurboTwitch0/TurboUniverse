import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { chromium } from 'playwright';
import { createVercelApp } from '../api/index.mjs';
import catalog from '../server/catalog.json' with { type: 'json' };

const app = express();
const api = createVercelApp({ blobToken: '', adminKey: '' });
app.use((req, res, next) => req.path.startsWith('/api/') ? api(req, res, next) : next());
app.use(express.static('dist'));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const executablePath = process.env.CHROMIUM_PATH || (existsSync(edge) ? edge : existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const listing = await (await context.request.get(`${origin}/api/projects`)).json();
  assert.equal(listing.projects.length, catalog.length);
  for (const title of ['TurboWatch']) {
    const project = listing.projects.find(item => item.title === title);
    assert.equal(project.status, 'setup-pending');
    assert.ok(project.url.startsWith('https://github.com/TurboTwitch0/'));
  }
  await page.goto(origin);
  await page.getByRole('button', { name: 'Open AI studio', exact: true }).click();
  await page.getByRole('button', { name: 'Sample tour', exact: true }).click();
  await page.locator('.ai-notice:visible').waitFor();
  assert.match(await page.locator('.ai-notice:visible').innerText(), /does not generate AI answers/);
  await page.waitForLoadState('networkidle');
  const requests = [];
  page.on('request', request => { if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url()); });
  const prompt = page.getByRole('textbox', { name: 'Your prompt', exact: true });
  const submit = page.getByRole('button', { name: 'Try demo', exact: true });
  await prompt.fill('   ');
  assert.equal(await submit.isDisabled(), true);
  for (const [mode, sample] of [['Chat', 'productive afternoon'], ['Writing', 'Hey everyone!'], ['Studying', 'Water cycle practice'], ['Coding', 'function add(a, b)'], ['Brainstorming', 'Orbit Crew']]) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    await page.locator('.ai-section:visible .ai-starters button').click();
    assert.equal(await page.locator('.ai-section:visible .ai-message-user').count(), 1);
    assert.ok((await page.locator('.ai-section:visible .ai-message-sample').innerText()).includes(sample));
    assert.match(await page.locator('.ai-section:visible .ai-message-sample').innerText(), /Demo · sample reply/);
  }
  await prompt.fill('<script>window.badDemo = true</script> Custom question');
  await prompt.press('Control+Enter');
  assert.equal(await page.evaluate(() => window.badDemo), undefined);
  assert.match(await page.locator('.ai-section:visible .ai-message-sample').last().innerText(), /cannot generate a custom answer/);
  const reply = page.locator('.ai-section:visible .ai-message-sample').last();
  await reply.getByRole('button', { name: /^Copy sample reply/ }).click();
  await reply.getByText('Reply copied.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await reply.locator('p').innerText());
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  await reply.getByRole('button', { name: /^Copy sample reply/ }).click();
  const manual = reply.getByRole('textbox', { name: /^Text of sample reply/ });
  await manual.waitFor();
  assert.equal(await manual.inputValue(), await reply.locator('p').innerText());
  assert.equal(await manual.evaluate(node => node.readOnly && node === document.activeElement && node.selectionStart === 0 && node.selectionEnd === node.value.length), true);
  await prompt.fill('First line');
  await prompt.press('End');
  await prompt.press('Enter');
  assert.equal(await prompt.inputValue(), 'First line\n', 'Plain Enter adds a new line');
  await page.getByRole('button', { name: 'Clear chat', exact: true }).click();
  assert.equal(await page.locator('.ai-section:visible .ai-message').count(), 0);
  await prompt.fill('Keep this sample draft');
  await page.getByRole('button', { name: 'Expand chat', exact: true }).click();
  const expandedDemo = page.getByRole('dialog', { name: 'Expanded chat' });
  await expandedDemo.getByText('Prewritten replies', { exact: true }).waitFor();
  assert.ok(await expandedDemo.getByRole('button', { name: 'Exit expanded chat' }).evaluate(el => el === document.activeElement));
  assert.equal(await prompt.inputValue(), 'Keep this sample draft');
  await page.keyboard.press('Escape');
  await expandedDemo.waitFor({ state: 'hidden' });
  assert.ok(await page.getByRole('button', { name: 'Expand chat' }).evaluate(el => el === document.activeElement));
  assert.equal(await prompt.inputValue(), 'Keep this sample draft');
  await page.getByRole('button', { name: 'Free local AI', exact: true }).click();
  await prompt.fill('Keep this local draft');
  await page.getByRole('button', { name: 'Sample tour', exact: true }).click();
  assert.equal(await prompt.inputValue(), 'Keep this sample draft');
  await page.getByRole('button', { name: 'Clear chat', exact: true }).click();
  assert.deepEqual(requests, []);
  const screenshots = path.resolve('../ai-checks');
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: path.join(screenshots, 'desktop.png'), fullPage: true });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByRole('button', { name: 'Toggle navigation', exact: true }).click();
    await page.getByRole('button', { name: 'The universe', exact: true }).click();
    await page.getByRole('button', { name: 'Toggle navigation', exact: true }).click();
    await page.getByRole('button', { name: 'AI studio', exact: true }).click();
    await page.getByRole('button', { name: 'Sample tour', exact: true }).click();
    await prompt.fill('A'.repeat(2000));
    await submit.click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('.ai-section:visible .ai-message-user').last().evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await page.screenshot({ path: path.join(screenshots, `mobile-${width}.png`), fullPage: true });
  }
  assert.deepEqual(errors, []);
  console.log('AI demo: five modes, honest samples, custom fallback, clear, reply copying/fallback, keyboard submit, no API requests, pending catalog links, desktop/390/320px passed.');

  // Exercise real setup and recovery with no adapter, no cache and no model download.
  const limited = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const outside = [];
  await limited.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
    Object.defineProperty(window, 'caches', { get() { throw new DOMException('Unavailable', 'SecurityError'); } });
  });
  await limited.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin + '/')) return route.continue();
    outside.push(url);
    return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'invalid file' });
  });
  const mobile = await limited.newPage();
  mobile.on('pageerror', error => errors.push(error.message));
  const control = name => mobile.getByRole('button', { name, exact: true });
  const draft = mobile.getByRole('textbox', { name: 'Your prompt', exact: true });
  await mobile.goto(origin + '/#ai');
  await mobile.getByText(/Browser storage is unavailable/).waitFor();
  assert.equal(await control('CPU').getAttribute('aria-pressed'), 'true');
  await control('WebGPU').click();
  await mobile.getByText(/WebGPU is unavailable/).waitFor();
  assert.ok(await control('Download free model').isDisabled());
  await control('Use CPU').click();
  const activity = mobile.getByRole('combobox', { name: 'Choose an AI activity' });
  await activity.selectOption({ label: 'Writing' });
  await mobile.locator('.ai-starters button').click();
  const writing = await draft.inputValue();
  assert.match(writing, /study group/);
  assert.ok(await control('Send prompt').isDisabled());
  await activity.selectOption({ label: 'Chat' });
  assert.equal(await draft.inputValue(), '');
  await control('Expand chat').tap();
  const expanded = mobile.getByRole('dialog', { name: 'Expanded chat' });
  await expanded.getByRole('button', { name: 'Model controls' }).waitFor();
  await mobile.setViewportSize({ width: 320, height: 360 });
  await draft.fill('12 × 8');
  await control('Calculate').tap();
  const result = mobile.locator('.ai-section:visible .ai-message-assistant');
  assert.equal(await result.locator('strong').innerText(), 'Local calculator');
  assert.equal(await result.locator('p').innerText(), '96');
  assert.equal(await result.getByRole('button', { name: /^Copy calculator reply/ }).count(), 1);
  assert.ok(await expanded.evaluate(modal => modal.scrollWidth <= modal.clientWidth && modal.scrollHeight <= modal.clientHeight + 1));
  assert.ok(await draft.evaluate(el => el.getBoundingClientRect().bottom <= window.innerHeight));
  await control('Exit expanded chat').tap();
  await mobile.setViewportSize({ width: 390, height: 844 });
  assert.equal(await result.locator('p').innerText(), '96');
  console.log('PASS expanded chat, Escape and touch exit, 320 × 360 layout, preserved draft, result and focus.');
  const [exported] = await Promise.all([mobile.waitForEvent('download'), control('Save chat as text').click()]);
  assert.equal(await readFile(await exported.path(), 'utf8'), 'You\n12 × 8\n\nLocal calculator\n96');
  await mobile.reload();
  await result.getByText('Local calculator').waitFor();
  assert.equal(await result.locator('p').innerText(), '96');
  await draft.fill('What is 12 times 8? Explain each step.');
  assert.ok(await control('Send prompt').isDisabled());
  await control('Clear chat').click();
  assert.equal(await result.count(), 0);
  console.log('PASS exact calculation, labeled export and tab recovery without a model or external requests.');
  await activity.selectOption({ label: 'Writing' });
  assert.equal(await draft.inputValue(), writing);
  assert.deepEqual(outside, []);
  await control('Download free model').click();
  await mobile.getByRole('alert').filter({ hasText: 'verify part 1' }).waitFor();
  assert.equal(outside.length, 1);
  assert.match(outside[0], /^https:\/\/registry\.npmjs\.org\/tripilot-model-qwen-part-1\//);
  assert.equal(await draft.inputValue(), writing);
  await control('Open sample tour').click();
  await mobile.locator('.ai-notice:visible').waitFor();
  assert.ok(await control('Sample tour').evaluate(element => element === document.activeElement));
  await control('Free local AI').click();
  assert.equal(await draft.inputValue(), writing);
  assert.deepEqual(errors, []);
  await limited.close();
  console.log('PASS mobile CPU selection, blocked storage, editable starters, corrupt download rejection and sample tour focus.');

  const pair = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const first = await pair.newPage();
  const second = await pair.newPage();
  let release, attempts = 0;
  const held = new Promise(resolve => { release = resolve; });
  const registry = 'https://registry.npmjs.org/**';
  await pair.route(registry, async route => {
    attempts++;
    await held;
    await route.abort().catch(() => {});
  });
  const action = (tab, name) => tab.getByRole('button', { name, exact: true });
  try {
    for (const tab of [first, second]) {
      tab.on('pageerror', error => errors.push(error.message));
      await tab.goto(origin + '/#ai');
      await action(tab, 'CPU').click();
    }
    await Promise.all([first.waitForRequest(registry), action(first, 'Download free model').click()]);
    await action(second, 'Download free model').click();
    await second.getByText('Waiting for another tab').waitFor();
    await action(second, 'Cancel download').click();
    await action(second, 'Download free model').waitFor();
    assert.equal(attempts, 1, 'The waiting tab should not request duplicate model data');
    assert.ok(await action(first, 'Cancel download').isVisible());
    await action(first, 'Cancel download').click();
    await action(first, 'Download free model').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS two tabs share a download lock and cancelling a queued request leaves the other tab alone.');
  } finally {
    release();
    await pair.close();
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
