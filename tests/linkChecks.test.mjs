import test from 'node:test';
import assert from 'node:assert/strict';
import { getLinkCheck } from '../src/linkChecks.ts';

test('dated link notices identify the three exact checked destinations', () => {
  assert.equal(getLinkCheck('https://sites.google.com/stu.neisd.net/better-neisd-launchpad/home').kind, 'unavailable');
  assert.equal(getLinkCheck('https://sites.google.com/stu.neisd.net/koolkats6/home/').kind, 'google-access');
  const universeChat = getLinkCheck('https://sites.google.com/view/turbochat/full-page-embed');
  assert.equal(universeChat.kind, 'google-access');
  assert.equal(universeChat.label, 'Google sign-in required');
  assert.equal(universeChat.checkedOn, 'December 17, 2026');
  assert.match(universeChat.message, /signed-out visitors/);
  assert.match(getLinkCheck('https://sites.google.com/stu.neisd.net/better-neisd-launchpad/home').message, /November 30, 2026/);
});

test('replacement, unrelated, or malformed URLs do not inherit a stale access notice', () => {
  for (const url of [undefined, '', 'not a URL', 'https://example.com/updated-launchpad', 'https://sites.google.com/view/turbofocus/full-page-embed', 'https://sites.google.com/stu.neisd.net/koolkats6/home?authuser=1']) {
    assert.equal(getLinkCheck(url), undefined);
  }
});
