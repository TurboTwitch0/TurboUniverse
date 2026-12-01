import type { LocalMessage } from './localAI';

type Message = LocalMessage & { id: number };

/** Keep useful streamed output, or roll back just the failed attempt for a clean retry. */
export function recoverFailedLocalReply<T extends Message>(
  history: T[],
  answer: T,
  userId: number,
  question: string,
): { messages: T[]; prompt: string; partial: boolean } {
  if (answer.content.trim()) {
    return { messages: [...history, answer], prompt: '', partial: true };
  }
  return {
    messages: history.filter(message => message.id !== userId),
    prompt: question,
    partial: false,
  };
}
