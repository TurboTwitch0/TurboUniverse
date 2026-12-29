import test from 'node:test';
import assert from 'node:assert/strict';
import { localSessionSnapshot, readActivitySessions, saveActivitySessions } from '../src/lib/aiSessions.ts';

function storage(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const saved = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value) } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous); else delete globalThis.sessionStorage; });
  return saved;
}

test('Recent chats and drafts survive tab refresh, and Clear remains cleared', t => {
  storage(t);
  const sessions = new Map([['Chat', { messages: [{ id: 1, role: 'user', content: 'Hello' }], prompt: 'A draft' }]]);
  saveActivitySessions('test', sessions);
  assert.deepEqual(readActivitySessions('test', ['user', 'assistant']), sessions);
  sessions.set('Chat', { messages: [], prompt: '' });
  saveActivitySessions('test', sessions);
  assert.deepEqual(readActivitySessions('test', ['user', 'assistant']).get('Chat'), { messages: [], prompt: '' });
});

test('Session recovery bounds old data and rejects malformed message roles or duplicate IDs', t => {
  const saved = storage(t);
  saved.set('test', JSON.stringify({ Chat: { messages: [
    { id: 1, role: 'user', content: 'A'.repeat(7000) },
    { id: 1, role: 'user', content: 'Duplicate' },
    { id: 2, role: 'system', content: 'Invalid role' },
  ], prompt: 'B'.repeat(3000) } }));
  const recovered = readActivitySessions('test', ['user', 'assistant']).get('Chat');
  assert.equal(recovered.messages.length, 1);
  assert.equal(recovered.messages[0].content.length, 6000);
  assert.equal(recovered.prompt.length, 2000);
  recovered.messages = Array.from({ length: 60 }, (_, id) => ({ id, role: 'user', content: String(id) }));
  saveActivitySessions('test', new Map([['Chat', recovered]]));
  assert.equal(readActivitySessions('test', ['user']).get('Chat').messages.length, 40);
});

test('Blocked or corrupted browser storage leaves an empty usable workspace', t => {
  const saved = storage(t);
  saved.set('test', '{bad json');
  assert.equal(readActivitySessions('test', ['user']).size, 0);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('Blocked'); } });
  assert.equal(readActivitySessions('test', ['user']).size, 0);
  assert.doesNotThrow(() => saveActivitySessions('test', new Map()));
});

test('Reloading before output preserves an editable draft and never duplicates a pending turn', () => {
  const previous = [{ id: 1, role: 'user', content: '2 + 2' }, { id: 2, role: 'assistant', content: '4', model: 'Calculator' }];
  const messages = [...previous, { id: 3, role: 'user', content: 'Why?' }, { id: 4, role: 'assistant', content: '  ' }];
  assert.deepEqual(localSessionSnapshot({ messages, prompt: '' }, true), { messages: previous, prompt: 'Why?' });
  assert.deepEqual(localSessionSnapshot({ messages, prompt: 'Newer draft' }, true), { messages: previous, prompt: 'Newer draft' });
  assert.equal(messages.length, 4);
});

test('Recovery marks unfinished text without changing the live, completed or explicitly stopped answer', () => {
  const question = { id: 5, role: 'user', content: 'How?' };
  const answer = { id: 6, role: 'assistant', content: 'Start with', model: 'Qwen3' };
  const session = { messages: [question, answer], prompt: '' };
  assert.deepEqual(localSessionSnapshot(session, true).messages, [question, { ...answer, partial: 'error' }]);
  assert.equal(answer.partial, undefined);
  assert.equal(localSessionSnapshot(session, false), session);
  const stopped = { messages: [question, { ...answer, partial: 'stopped' }], prompt: '' };
  assert.equal(localSessionSnapshot(stopped, true), stopped);
});

test('Long local drafts and the source model survive recovery while user-supplied model labels are discarded', t => {
  storage(t);
  const prompt = 'tree '.repeat(1000);
  const messages = [
    { id: 1, role: 'user', content: 'Hi', model: 'Qwen3', partial: 'limit' },
    { id: 2, role: 'assistant', content: 'Hello', model: 'Qwen3', partial: 'limit' },
    { id: 3, role: 'assistant', content: 'Hi', model: 'Unknown', partial: 'unknown' },
    { id: 4, role: 'assistant', content: '96', model: 'Calculator' },
  ];
  saveActivitySessions('local', new Map([['Chat', { messages, prompt }]]), 6000);
  const recovered = readActivitySessions('local', ['user', 'assistant'], 6000).get('Chat');
  assert.equal(recovered.prompt, prompt);
  assert.deepEqual(recovered.messages.map(item => item.model), [undefined, 'Qwen3', undefined, 'Calculator']);
  assert.deepEqual(recovered.messages.map(item => item.partial), [undefined, 'limit', undefined, undefined]);
});
