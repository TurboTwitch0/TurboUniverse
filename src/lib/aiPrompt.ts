import type { Backend } from './localAISupport';
import type { LocalMessage } from './localAI';

export const LOCAL_AI_INPUT_MAX_BYTES = 1200;
export const LOCAL_DRAFT_LIMIT = 6000;
// Leave room in the 2,048-token window for the system message, chat template and answer.
export const CPU_INPUT_TOKENS = 1400;
export type CountTokens = (text: string) => Promise<number>;
export class PromptLimitError extends Error {}

export function promptBytes(text: string) {
  return new TextEncoder().encode(text.trim()).length;
}

export function getLocalPromptError(text: string, backend: Backend = 'gpu', tokens?: number) {
  if (backend === 'cpu') {
    if (text.length > LOCAL_DRAFT_LIMIT) return 'Shorten this draft to 6,000 characters or split it into separate questions.';
    return tokens !== undefined && tokens > CPU_INPUT_TOKENS
      ? 'This prompt exceeds 1,400 tokens. Shorten it or ask one part at a time.'
      : null;
  }
  return promptBytes(text) > LOCAL_AI_INPUT_MAX_BYTES
    ? 'This prompt is too long for the small local model. Shorten it or ask one part at a time.'
    : null;
}

/** Keep the latest prompt intact, followed in priority by whole recent exchanges. */
export async function fitConversation(messages: LocalMessage[], countTokens: CountTokens | undefined, signal: AbortSignal) {
  const latest = messages.at(-1);
  if (latest?.role !== 'user' || !latest.content.trim()) throw new Error('Enter a message before asking local AI to reply.');
  const content = latest.content.trim();
  signal.throwIfAborted();
  const draftError = countTokens && getLocalPromptError(content, 'cpu');
  if (draftError) throw new PromptLimitError(draftError);
  const measure = countTokens ?? promptBytes;
  const size = await measure(content);
  signal.throwIfAborted();
  const error = getLocalPromptError(content, countTokens ? 'cpu' : 'gpu', size);
  if (error) throw new PromptLimitError(error);

  let remaining = (countTokens ? CPU_INPUT_TOKENS : LOCAL_AI_INPUT_MAX_BYTES) - size;
  const recent: LocalMessage[] = [{ role: 'user', content }];
  for (let i = messages.length - 2; i > 0 && recent.length < 7 && remaining > 0; i -= 2) {
    const answer = messages[i];
    const question = messages[i - 1];
    if (answer.role !== 'assistant' || question.role !== 'user' || !answer.content.trim() || !question.content.trim()) break;
    remaining -= await measure(answer.content.trim());
    signal.throwIfAborted();
    if (remaining <= 0) break;
    remaining -= await measure(question.content.trim());
    signal.throwIfAborted();
    if (remaining < 0) break;
    recent.unshift({ role: 'user', content: question.content.trim() }, { role: 'assistant', content: answer.content.trim() });
  }
  return recent;
}
