import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverFailedLocalReply } from '../src/lib/ai-retry.ts';

const completed = [
  { id: 0, role: 'user', content: 'Explain evaporation.' },
  { id: 1, role: 'assistant', content: 'Liquid water becomes water vapor.' },
];

test('A failure before output restores one draft and keeps earlier conversation out of the rollback', () => {
  const question = 'Explain evaporation.';
  const failedUser = { id: 2, role: 'user', content: question };
  const history = [...completed, failedUser];
  const recovered = recoverFailedLocalReply(history, { id: 3, role: 'assistant', content: '' }, failedUser.id, question);
  assert.deepEqual(recovered, { messages: completed, prompt: question, partial: false });
  const retryRequest = [...recovered.messages, { id: 4, role: 'user', content: recovered.prompt }];
  assert.deepEqual(retryRequest.map(({ role, content }) => ({ role, content })), [
    ...completed.map(({ role, content }) => ({ role, content })),
    { role: 'user', content: question },
  ], 'Retry contains the new question once and preserves an earlier identical question');
  assert.deepEqual(history, [...completed, failedUser], 'Recovery does not mutate the captured request history');
});

test('Whitespace-only output also rolls back an unsuccessful attempt', () => {
  const user = { id: 6, role: 'user', content: 'Help me study.' };
  const recovered = recoverFailedLocalReply([user], { id: 7, role: 'assistant', content: ' \n\t' }, user.id, user.content);
  assert.deepEqual(recovered, { messages: [], prompt: user.content, partial: false });
});

test('A failed stream keeps useful partial output without pre-filling a duplicate question', () => {
  const user = { id: 8, role: 'user', content: 'Explain condensation.' };
  const answer = { id: 9, role: 'assistant', content: 'Water vapor cools and forms' };
  const history = [...completed, user];
  const recovered = recoverFailedLocalReply(history, answer, user.id, user.content);
  assert.deepEqual(recovered, { messages: [...history, answer], prompt: '', partial: true });
  const followUpRequest = [...recovered.messages, { id: 10, role: 'user', content: 'Please finish that explanation.' }];
  assert.equal(followUpRequest.filter(message => message.role === 'user' && message.content === user.content).length, 1);
  assert.equal(recovered.messages.at(-1).content, answer.content, 'Keep the exact streamed text for reading and copying');
});
