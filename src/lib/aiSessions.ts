export type ChatRole = 'user' | 'assistant' | 'sample';
export type ChatMessage<R extends ChatRole> = {
  id: number;
  role: R;
  content: string;
  model?: 'Qwen3' | 'Calculator';
  partial?: 'limit' | 'stopped' | 'error';
};
export type ActivitySession<R extends ChatRole> = { messages: ChatMessage<R>[]; prompt: string };

type LocalSession = ActivitySession<'user' | 'assistant'>;

/** A reload cannot resume a worker. Save an editable question or a labeled partial answer. */
export function localSessionSnapshot(session: LocalSession, busy: boolean): LocalSession {
  const { messages, prompt } = session;
  const answer = messages.at(-1);
  const question = messages.at(-2);
  if (!busy || question?.role !== 'user' || answer?.role !== 'assistant' || answer.partial) return session;
  if (!answer.content.trim()) return { messages: messages.slice(0, -2), prompt: prompt || question.content };
  return { messages: [...messages.slice(0, -1), { ...answer, partial: 'error' }], prompt };
}

/** Recover this tab's recent conversations without depending on browser storage. */
export function readActivitySessions<R extends ChatRole>(key: string, roles: readonly R[], draftLimit = 2000): Map<string, ActivitySession<R>> {
  const sessions = new Map<string, ActivitySession<R>>();
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return sessions;
    for (const [activity, raw] of Object.entries(saved).slice(0, 5)) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const session = raw as Record<string, unknown>;
      if (!Array.isArray(session.messages)) continue;
      const messages: ChatMessage<R>[] = [];
      const ids = new Set<number>();
      for (const rawMessage of session.messages.slice(-40)) {
        if (!rawMessage || typeof rawMessage !== 'object' || Array.isArray(rawMessage)) continue;
        const message = rawMessage as Record<string, unknown>;
        if (!Number.isSafeInteger(message.id) || (message.id as number) < 0 || ids.has(message.id as number)
          || !roles.includes(message.role as R) || typeof message.content !== 'string') continue;
        ids.add(message.id as number);
        messages.push({
          id: message.id as number, role: message.role as R, content: message.content.slice(0, 6000),
          ...(message.role === 'assistant' && (message.model === 'Qwen3' || message.model === 'Calculator') ? { model: message.model } : {}),
          ...(message.role === 'assistant' && (message.partial === 'limit' || message.partial === 'stopped' || message.partial === 'error')
            ? { partial: message.partial } : {}),
        });
      }
      sessions.set(activity, { messages, prompt: typeof session.prompt === 'string' ? session.prompt.slice(0, draftLimit) : '' });
    }
  } catch { /* An unavailable or full store still allows a conversation in memory. */ }
  return sessions;
}

export function saveActivitySessions<R extends ChatRole>(key: string, sessions: Map<string, ActivitySession<R>>, draftLimit = 2000) {
  try {
    const saved = Object.fromEntries([...sessions].slice(0, 5).map(([activity, session]) => [activity, {
      messages: session.messages.slice(-40).map(message => ({ ...message, content: message.content.slice(0, 6000) })),
      prompt: session.prompt.slice(0, draftLimit),
    }]));
    sessionStorage.setItem(key, JSON.stringify(saved));
  } catch { /* Storage restrictions must not interrupt writing or replies. */ }
}
