import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { createVercelApp } from '../api/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const temporaryParent = path.resolve(tmpdir());
const temporary = await mkdtemp(path.join(temporaryParent, 'turbo-radio-lifecycle-'));
const vite = await createServer({ root, configFile: false, cacheDir: path.join(temporary, 'vite'), plugins: [react()], server: { middlewareMode: true, hmr: false } });
const app = express();
const api = createVercelApp({ blobToken: '', adminKey: '' });
app.use((request, response, next) => request.path.startsWith('/api/') ? api(request, response, next) : next());
app.use(vite.middlewares);
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const executablePath = process.env.CHROMIUM_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(candidate => existsSync(candidate));
const errors = [], externalRequests = [], mutations = [];
let browser;

function observeRadio() {
  window.radioContexts = []; window.radioActions = {}; window.radioPositions = [];
  localStorage.setItem('turbo-universe-winter', JSON.stringify({ display: 'on', snow: false }));
  localStorage.setItem('turbo-universe-radio', JSON.stringify({ trackId: 'bells', volume: .35, muted: true, hidden: false, repeat: false }));
  const NativeAudioContext = window.AudioContext;
  window.AudioContext = class extends NativeAudioContext {
    constructor(...args) { super(...args); window.radioContexts.push(this); }
  };
  const session = navigator.mediaSession;
  const nativeAction = session.setActionHandler.bind(session), nativePosition = session.setPositionState.bind(session);
  session.setActionHandler = (action, handler) => { window.radioActions[action] = handler; nativeAction(action, handler); };
  session.setPositionState = position => { window.radioPositions.push(position); nativePosition(position); };
  // The controlled API creates only an about:blank iframe; no media is loaded.
  window.YT = { Player: class {
    constructor(element, options) {
      this.events = options.events; this.playCalls = 0; this.pauseCalls = 0; this.destroyCalls = 0; this.position = 0;
      this.iframe = document.createElement('iframe'); this.iframe.src = 'about:blank'; element.replaceWith(this.iframe);
      window.radioVideo = this;
      window.releaseRadioVideo = () => this.events.onReady();
    }
    playVideo() { this.playCalls++; this.events.onStateChange({ data: 1 }); }
    pauseVideo() { this.pauseCalls++; this.events.onStateChange({ data: 2 }); }
    stopVideo() { this.events.onStateChange({ data: 0 }); }
    destroy() { this.destroyCalls++; this.iframe.remove(); }
    setVolume(value) { this.volume = value; }
    mute() { this.muted = true; }
    unMute() { this.muted = false; }
    emit(data) { this.events.onStateChange({ data }); }
  } };
}

async function fixture(width) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.route('**/*', route => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin) { externalRequests.push(request.url()); return route.abort(); }
    if (!['GET', 'HEAD'].includes(request.method())) mutations.push(request.method());
    return route.continue();
  });
  await context.addInitScript(observeRadio);
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/#collection`);
  const radio = page.locator('.christmas-player');
  const restore = page.getByRole('button', { name: 'Show Christmas radio', exact: true });
  await restore.waitFor();
  return { context, page, radio, restore };
}

async function focusIs(locator, message) { assert.equal(await locator.evaluate(element => element === document.activeElement), true, message); }
async function restoreRadio(test) {
  await test.restore.focus(); await test.page.keyboard.press('Enter');
  const minimize = test.radio.getByRole('button', { name: 'Minimize Christmas radio', exact: true });
  await minimize.waitFor(); await focusIs(minimize, 'Header restore focuses the accessible radio toggle');
}
async function quietVolume(test) {
  const volume = test.radio.getByRole('slider', { name: 'Music volume', exact: true });
  await volume.focus(); await test.page.keyboard.press('Home');
  for (let count = 0; count < 3; count++) await test.page.keyboard.press('ArrowRight');
  assert.equal(await volume.inputValue(), '3');
}
async function hiddenFocus(test, status) {
  await test.radio.getByRole('button', { name: 'Hide Christmas radio', exact: true }).click();
  assert.equal(await test.radio.isVisible(), false);
  await focusIs(test.restore, 'Fully hiding radio restores header control focus');
  assert.equal(await test.radio.getAttribute('data-status'), status);
}
async function retainedLocal(test, position) {
  assert.equal(await test.radio.getByLabel('Pick your holiday track', { exact: true }).inputValue(), 'deck-the-halls');
  assert.equal(await test.radio.getByRole('slider', { name: 'Music volume', exact: true }).inputValue(), '3');
  assert.equal(await test.radio.getByRole('button', { name: 'Unmute Christmas music', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await test.radio.getByRole('button', { name: 'Repeat Deck the Halls', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.ok(Number(await test.radio.locator('.christmas-seek').inputValue()) >= position - .1, 'Hide/Restore keeps the current playback position');
  assert.equal(await test.page.evaluate(() => window.radioContexts.length), 1, 'Restoring does not replace the local audio engine');
}

try {
  browser = await chromium.launch({ executablePath, headless: true, args: ['--mute-audio'] });
  for (const width of [1440, 390]) {
    const local = await fixture(width);
    try {
      await restoreRadio(local);
      await local.radio.getByLabel('Pick your holiday track', { exact: true }).selectOption('deck-the-halls');
      await quietVolume(local);
      await local.radio.getByRole('button', { name: 'Repeat Deck the Halls', exact: true }).click();
      await local.radio.getByRole('button', { name: 'Play Christmas music', exact: true }).click();
      await local.page.waitForFunction(() => navigator.mediaSession.playbackState === 'playing' && navigator.mediaSession.metadata?.title === 'Deck the Halls');
      await local.page.evaluate(() => window.radioActions.seekto({ action: 'seekto', seekTime: 8 }));
      await local.page.waitForFunction(() => navigator.mediaSession.playbackState === 'playing' && window.radioPositions.at(-1)?.position >= 8);
      await hiddenFocus(local, 'playing');
      const hiddenAt = await local.page.evaluate(() => window.radioPositions.at(-1).position);
      await local.page.waitForFunction(position => window.radioPositions.at(-1)?.position > position + .2, hiddenAt);
      await restoreRadio(local); await retainedLocal(local, hiddenAt);
      await local.radio.getByRole('button', { name: 'Pause & hide', exact: true }).click();
      assert.equal(await local.radio.isVisible(), false);
      await local.page.waitForFunction(() => navigator.mediaSession.playbackState === 'paused');
      await focusIs(local.restore, 'Pause & hide restores header focus');
      const pausedAt = await local.page.evaluate(() => window.radioPositions.at(-1).position);
      await restoreRadio(local); await retainedLocal(local, pausedAt);
      assert.equal(await local.radio.getAttribute('data-status'), 'paused');
      assert.ok(Math.abs(Number(await local.radio.locator('.christmas-seek').inputValue()) - pausedAt) < .1);
      await local.radio.getByRole('button', { name: 'Play Christmas music', exact: true }).click();
      await local.page.waitForFunction(() => navigator.mediaSession.playbackState === 'playing');
      await hiddenFocus(local, 'playing');
      await local.page.evaluate(() => window.radioContexts[0].suspend());
      await local.page.waitForFunction(() => navigator.mediaSession.playbackState === 'paused' && !document.querySelector('.radio-playing-dot'));
      const interruptedAt = await local.page.evaluate(() => window.radioPositions.at(-1).position);
      await restoreRadio(local); await retainedLocal(local, interruptedAt);
      assert.equal(await local.radio.getAttribute('data-status'), 'paused');
      assert.equal(await local.page.evaluate(() => window.radioContexts[0].state), 'suspended', 'Restore does not override an actual device interruption');
      assert.match(await local.radio.locator('.christmas-player-status').innerText(), /Audio was paused by your device/);
      console.log(`PASS ${width}px local Hide/Restore, continuing hidden bells, pause/hide, position/track/volume/mute/repeat retention, and hidden AudioContext interruption`);
    } finally { await local.context.close(); }

    const video = await fixture(width);
    try {
      await restoreRadio(video);
      await video.radio.getByLabel('Pick your holiday track', { exact: true }).selectOption('E8gmARGvPlI');
      await quietVolume(video);
      await video.radio.getByRole('button', { name: 'Play Christmas music', exact: true }).click();
      await video.page.waitForFunction(() => typeof window.releaseRadioVideo === 'function');
      await hiddenFocus(video, 'paused');
      await video.page.evaluate(() => window.releaseRadioVideo());
      assert.equal(await video.page.evaluate(() => window.radioVideo.playCalls), 0, 'A late video ready callback cannot start hidden media');
      await restoreRadio(video);
      assert.equal(await video.radio.getAttribute('data-status'), 'paused');
      await video.radio.getByRole('button', { name: 'Play Christmas music', exact: true }).click();
      await video.page.waitForFunction(() => document.querySelector('.christmas-player')?.dataset.status === 'playing');
      await video.page.evaluate(() => { window.radioVideo.position = 17.5; });
      await hiddenFocus(video, 'paused');
      await video.page.evaluate(() => window.radioVideo.emit(1));
      await video.page.waitForFunction(() => !document.querySelector('.radio-playing-dot'));
      await restoreRadio(video);
      assert.equal(await video.radio.getByLabel('Pick your holiday track', { exact: true }).inputValue(), 'E8gmARGvPlI');
      assert.equal(await video.radio.getByRole('slider', { name: 'Music volume', exact: true }).inputValue(), '3');
      assert.equal(await video.radio.getByRole('button', { name: 'Unmute Christmas music', exact: true }).getAttribute('aria-pressed'), 'true');
      assert.equal(await video.radio.getAttribute('data-status'), 'paused');
      assert.deepEqual(await video.page.evaluate(() => ({ position: window.radioVideo.position, plays: window.radioVideo.playCalls, destroyed: window.radioVideo.destroyCalls, volume: window.radioVideo.volume })), { position: 17.5, plays: 1, destroyed: 0, volume: 0 });
      console.log(`PASS ${width}px fully hidden controlled video pauses, late callbacks stay paused, header restore retains track/time/volume/mute without autoplay`);
    } finally { await video.context.close(); }
  }
  assert.deepEqual(errors, []); assert.deepEqual(externalRequests, []); assert.deepEqual(mutations, []);
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve)); await vite.close();
  const resolved = path.resolve(temporary);
  assert.ok(path.isAbsolute(resolved) && path.dirname(resolved) === temporaryParent && path.basename(resolved).startsWith('turbo-radio-lifecycle-'));
  await rm(resolved, { recursive: true, force: true });
}
