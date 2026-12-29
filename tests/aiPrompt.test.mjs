import test from 'node:test';
import assert from 'node:assert/strict';
import { CPU_INPUT_TOKENS, fitConversation, getLocalPromptError, PromptLimitError } from '../src/lib/aiPrompt.ts';

const user = content => ({ role: 'user', content });
const assistant = content => ({ role: 'assistant', content });
const signal = new AbortController().signal;

test('CPU accepts longer text when the actual token budget permits it, preserving the entire latest turn', async () => {
  const question = user('word '.repeat(1000) + 'What comes last?');
  const prompt = [user('Earlier'), assistant('Reply'), question];
  const count = async text => text.split(/\s+/).length;
  assert.deepEqual(await fitConversation(prompt, count, signal), prompt);
  await assert.rejects(fitConversation(prompt, undefined, signal), PromptLimitError);
  await assert.rejects(fitConversation(prompt, async () => CPU_INPUT_TOKENS + 1, signal), /1,400 tokens/);
  assert.deepEqual(await fitConversation(prompt, async () => CPU_INPUT_TOKENS, signal), [question]);
});

test('History keeps whole exchanges, never fragments of a previous prompt or an orphan answer', async () => {
  const history = [user('🚀'.repeat(290)), assistant('I can help'), user('More please'), assistant('Certainly'), user('Summarize our exchange')];
  assert.deepEqual(await fitConversation(history, undefined, signal), history.slice(-3));
  assert.deepEqual(await fitConversation([user('Stopped'), user('New')], undefined, signal), [user('New')]);
  assert.deepEqual(await fitConversation([user('One'), assistant(''), user('Two')], undefined, signal), [user('Two')]);
  await assert.rejects(fitConversation([assistant('Not a question')], undefined, signal), /Enter a message/);
  const many = [...Array.from({ length: 10 }, (_, i) => [user('Q' + i), assistant('A' + i)]).flat(), user('End')];
  assert.deepEqual(await fitConversation(many, undefined, signal), many.slice(-7));
});

test('Prompt checks use trimmed bytes for WebGPU and counted tokens for CPU', () => {
  assert.equal(getLocalPromptError(' 🚀'.trim().repeat(300) + '  ', 'gpu'), null);
  assert.match(getLocalPromptError('🚀'.repeat(301), 'gpu'), /Shorten/);
  assert.equal(getLocalPromptError('🚀'.repeat(301), 'cpu', 602), null);
  assert.match(getLocalPromptError('a'.repeat(6001), 'cpu', 800), /6,000/);
});

test('Cancelling a token count does not continue into earlier history', async () => {
  const controller = new AbortController();
  let calls = 0;
  const count = async () => { calls++; controller.abort(); return 1; };
  await assert.rejects(fitConversation([user('A'), assistant('B'), user('C')], count, controller.signal), { name: 'AbortError' });
  assert.equal(calls, 1);
  await assert.rejects(fitConversation([user('A')], count, controller.signal), { name: 'AbortError' });
  await assert.rejects(fitConversation([user('x'.repeat(6001))], count, signal), PromptLimitError);
  assert.equal(calls, 1);
});
