import test from 'node:test';
import assert from 'node:assert/strict';
import { getLinkCheck } from '../src/linkChecks.ts';

test('dated link notices identify the three exact checked destinations', () => {
  assert.equal(getLinkCheck('https://sites.google.com/stu.neisd.net/better-neisd-launchpad/home').kind, 'unavailable');
  assert.equal(getLinkCheck('https://sites.google.com/stu.neisd.net/koolkats6/home/').kind, 'google-access');
  assert.equal(getLinkCheck('https://sites.google.com/view/turbochat/full-page-embed').kind, 'google-access');
  assert.match(getLinkCheck('https://sites.google.com/stu.neisd.net/better-neisd-launchpad/home').message, /November 30, 2026/);
});

test('replacement, unrelated, or malformed URLs do not inherit a stale access notice', () => {
  for (const url of [undefined, '', 'not a URL', 'https://example.com/updated-launchpad', 'https://sites.google.com/view/turbofocus/full-page-embed', 'https://sites.google.com/stu.neisd.net/koolkats6/home?authuser=1']) {
    assert.equal(getLinkCheck(url), undefined);
  }
});
