import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../server/catalog.json' with { type: 'json' };
import { findPopularWorld, getWorldPresentation, POPULAR_WORLDS } from '../src/popularWorlds.ts';

const chat = POPULAR_WORLDS[0];

test('a matching title alone cannot claim a curated destination', () => {
  for (const title of ['TurboChat', 'Turbo Chat', 'TURBOCHAT', 'TurboStudy', 'StudyOrbit']) {
    const unrelated = { id: 'owner-world', title, url: 'https://example.com/other', description: 'Owner copy' };
    assert.equal(getWorldPresentation(unrelated), undefined);
    assert.equal(findPopularWorld([unrelated], chat.id), undefined);
    assert.equal(unrelated.description, 'Owner copy');
  }
});

test('verified destination URLs retain presentation without relying on a title', () => {
  const imported = { id: 'owner-import', title: 'My conversation link', url: chat.url.replace(/\/$/, '') };
  assert.equal(getWorldPresentation(imported), chat);
  assert.equal(findPopularWorld([imported], chat.id), imported);
  for (const url of [undefined, '', 'javascript:alert(1)', `${chat.url}unrelated`, `${chat.url}?different=app`]) {
    assert.equal(getWorldPresentation({ ...imported, url }), undefined);
  }
});

test('canonical IDs take priority over earlier duplicate URLs and conflicting titles', () => {
  const duplicate = Object.freeze({ id: 'owner-import', title: chat.displayTitle, url: chat.url });
  const canonical = Object.freeze({ id: chat.id, title: 'Owner title', url: 'https://example.com/owner-update', description: 'Keep this copy' });
  const projects = Object.freeze([duplicate, canonical]);
  assert.equal(findPopularWorld(projects, chat.id), canonical);
  assert.equal(getWorldPresentation(canonical), chat);
  assert.equal(getWorldPresentation({ ...canonical, title: POPULAR_WORLDS[1].displayTitle, url: POPULAR_WORLDS[1].url }), chat);
  assert.deepEqual(projects, [duplicate, canonical]);
  assert.equal(findPopularWorld(projects, 'unrecognized-world'), undefined);
});

test('a canonical pending record remains authoritative over a published duplicate', () => {
  const duplicate = { id: 'owner-import', title: chat.displayTitle, url: chat.url };
  const pending = { id: chat.id, title: chat.displayTitle, url: chat.url, status: 'setup-pending' };
  assert.equal(findPopularWorld([duplicate, pending], chat.id), pending);
});

test('the current catalog retains all four genuine curated presentations and record identities', () => {
  const snapshot = JSON.stringify(catalog);
  for (const world of POPULAR_WORLDS) {
    const project = findPopularWorld(catalog, world.id);
    assert.ok(project);
    assert.equal(project.id, world.id);
    assert.equal(getWorldPresentation(project), world);
  }
  assert.equal(catalog.filter(project => getWorldPresentation(project)).length, POPULAR_WORLDS.length);
  assert.equal(JSON.stringify(catalog), snapshot);
});
