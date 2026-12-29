import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { generateLocalReply, getLocalAIState, loadLocalAI, stopLocalReply, subscribeLocalAI, unloadLocalAI, type LoadOptions } from '../lib/localAI';
import { LOCAL_DRAFT_LIMIT, PromptLimitError } from '../lib/aiPrompt';
import { calculate } from '../lib/calculator';
import type { Backend } from '../lib/localAISupport';
import AIChatPane from './AIChatPane';
import LocalModelPanel from './LocalModelPanel';
import { localSessionSnapshot, readActivitySessions, saveActivitySessions, type ChatMessage } from '../lib/aiSessions';
import { recoverFailedLocalReply } from '../lib/ai-retry';
import './ai-demo.css';

const activities = [
  { title: 'Chat', hint: 'What are you curious about?', prompt: 'Explain why the sky is blue in three simple sentences.' },
  { title: 'Writing', hint: 'What are you writing?', prompt: 'Write a friendly invitation to a weekend study group.' },
  { title: 'Studying', hint: 'What would you like to learn?', prompt: 'Explain evaporation, then ask me one practice question.' },
  { title: 'Coding', hint: 'What are you building?', prompt: 'Show a short JavaScript function that adds two numbers, and explain it.' },
  { title: 'Brainstorming', hint: 'What ideas can we explore?', prompt: 'Suggest five fun names for a space club.' },
];
type Message = ChatMessage<'user' | 'assistant'>;
type Props = { initialPrompt?: string; embedded?: boolean; active?: boolean; onSampleTour?: () => void; starterRequest?: number };

export default function LocalAIChat({ initialPrompt = '', embedded = false, active = true, onSampleTour, starterRequest = 0 }: Props) {
  const sessionKey = embedded ? 'turbo-chromebook-ai-sessions' : 'turbo-local-ai-sessions';
  const [sessions] = useState(() => readActivitySessions(sessionKey, ['user', 'assistant'] as const, LOCAL_DRAFT_LIMIT));
  const saved = sessions.get(activities[0].title);
  const [activity, setActivity] = useState(activities[0]);
  const [model, setModel] = useState(getLocalAIState);
  const [backend, setBackend] = useState<Backend>('cpu');
  const [thinkingByActivity, setThinkingByActivity] = useState<Record<string, boolean>>({ Chat: true });
  const thinking = thinkingByActivity[activity.title] ?? false;
  const [messages, setMessages] = useState<Message[]>(() => saved?.messages || []);
  const [prompt, setPrompt] = useState(() => initialPrompt || saved?.prompt || '');
  const calculation = calculate(prompt);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [focusTarget, setFocusTarget] = useState<'reply' | 'load' | null>(null);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const attempt = useRef(0);
  const generating = useRef(false);
  const nextId = useRef(1 + Math.max(-1, ...[...sessions.values()].flatMap(session => session.messages.map(message => message.id))));
  const visible = useRef(active);
  const previousStarter = useRef({ prompt: initialPrompt, request: starterRequest });
  const draftRevision = useRef(0);

  function setDraft(value: string) {
    draftRevision.current += 1;
    setPrompt(value);
  }

  useEffect(() => {
    sessions.set(activity.title, localSessionSnapshot({ messages, prompt }, busy));
    const timer = window.setTimeout(() => saveActivitySessions(sessionKey, sessions, LOCAL_DRAFT_LIMIT), 250);
    return () => window.clearTimeout(timer);
  }, [activity.title, messages, prompt, busy, sessionKey, sessions]);
  useEffect(() => {
    const save = () => saveActivitySessions(sessionKey, sessions, LOCAL_DRAFT_LIMIT);
    window.addEventListener('pagehide', save);
    return () => { window.removeEventListener('pagehide', save); save(); };
  }, [sessionKey]);

  useEffect(() => {
    const unsubscribe = subscribeLocalAI(setModel);
    return () => {
      attempt.current += 1;
      if (generating.current) stopLocalReply();
      generating.current = false;
      unsubscribe();
    };
  }, []);
  useEffect(() => {
    visible.current = active;
    if (!active && generating.current) { setStopping(true); stopLocalReply(); }
  }, [active]);
  useEffect(() => {
    if (initialPrompt && (initialPrompt !== previousStarter.current.prompt || starterRequest !== previousStarter.current.request)) setDraft(initialPrompt);
    previousStarter.current = { prompt: initialPrompt, request: starterRequest };
  }, [initialPrompt, starterRequest]);
  useEffect(() => {
    if (!focusTarget || busy) return;
    setFocusTarget(null);
    const focused = document.activeElement;
    const ownsFocus = focused === document.body || focused === input.current || !!focused?.closest('.ai-composer')
      || (focusTarget === 'load' && !!focused?.closest('.ai-model-panel'));
    const otherDialog = document.querySelector('[aria-modal="true"]:not(.ai-chat-dialog)');
    if (active && input.current?.getClientRects().length && ownsFocus && !otherDialog) {
      input.current.focus({ preventScroll: true });
    }
  }, [focusTarget, busy, active]);

  function chooseActivity(item: typeof activities[number]) {
    if (item.title === activity.title) return;
    sessions.set(activity.title, { messages, prompt });
    const previous = sessions.get(item.title);
    setActivity(item);
    setMessages(previous?.messages || []);
    setDraft(previous?.prompt || '');
    setError('');
  }

  function unload() {
    attempt.current += 1;
    generating.current = false;
    unloadLocalAI();
    setBusy(false); setStopping(false); setFocusTarget(null); setError('');
  }

  async function load(options: LoadOptions) {
    const current = ++attempt.current;
    setError('');
    try {
      await loadLocalAI(() => {}, options);
      if (attempt.current === current && visible.current) setFocusTarget('load');
    } catch (cause) {
      if (attempt.current !== current || (cause instanceof Error && cause.name === 'AbortError')) return;
      setError(cause instanceof Error ? cause.message : 'The model could not load. Check your connection and try again.');
    }
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || generating.current) return;
    if (calculation !== null && text === prompt) {
      setMessages([...messages,
        { id: nextId.current++, role: 'user', content: question },
        { id: nextId.current++, role: 'assistant', content: calculation, model: 'Calculator' },
      ]);
      setDraft('');
      setFocusTarget('reply');
      return;
    }
    if (model.status !== 'ready' || model.busy) return;
    generating.current = true;
    const current = ++attempt.current;
    const user: Message = { id: nextId.current++, role: 'user', content: question };
    const answerId = nextId.current++;
    const answer: Message = {
      id: answerId, role: 'assistant', content: '',
      ...(model.backend === 'cpu' ? { model: 'Qwen3' } : {}),
    };
    const history = [...messages, user];
    const sentDraftRevision = draftRevision.current;
    let streamedReply = '';
    setMessages([...history, answer]);
    setPrompt(''); setError(''); setBusy(true); setStopping(false);
    try {
      const reply = await generateLocalReply(history.map(({ role, content }) => ({ role, content })), activity.title, (content, partial) => {
        if (attempt.current === current) {
          streamedReply = content;
          setMessages(items => items.map(item => item.id === answerId ? { ...item, content, partial } : item));
        }
      }, thinking);
      if (attempt.current === current && !reply.trim() && !streamedReply.trim()) {
        // Stopping before the first word should leave an editable question, not an unanswered turn.
        setMessages(messages);
        if (draftRevision.current === sentDraftRevision) setPrompt(text);
      }
    } catch (cause) {
      if (attempt.current !== current) return;
      const recovery = recoverFailedLocalReply<Message>(history, { ...answer, content: streamedReply, partial: 'error' }, user.id, question);
      // A newer draft (including an intentional clear) owns the composer.
      if (draftRevision.current === sentDraftRevision) setPrompt(recovery.prompt);
      setMessages(recovery.messages);
      if (cause instanceof PromptLimitError) return;
      unloadLocalAI();
      const failure = cause instanceof Error ? cause.message : 'The model could not finish. Try a shorter prompt.';
      setError(failure + (recovery.partial ? ' Your partial reply is kept above. Reload the model to ask a follow-up.' : ''));
    } finally {
      if (attempt.current === current) { generating.current = false; setBusy(false); setStopping(false); if (visible.current) setFocusTarget('reply'); }
    }
  }

  return <section className={`ai-section ai-local-section${embedded ? ' ai-local-embedded' : ' content-section'}`} aria-label="Local AI workspace">
    <div className="ai-workspace">
      <LocalModelPanel active={active} model={model} onLoad={load} onUnload={unload} onBackend={setBackend}
        error={error} setError={setError} onSampleTour={onSampleTour} thinking={thinking}
        onThinking={enabled => setThinkingByActivity(values => ({ ...values, [activity.title]: enabled }))} />
      <AIChatPane active={active} activities={activities} activity={activity} choose={chooseActivity}
        messages={messages} prompt={prompt} input={input} onChange={setDraft} onSend={send}
        onClear={() => { setMessages([]); setDraft(''); setError(''); }}
        local={{
          ready: model.status === 'ready' && !model.busy, error, detail: model.detail,
          calculator: calculation !== null,
          backend: model.backend ?? backend, countTokens: model.countTokens,
          busy, stopping, onStop: () => { setStopping(true); stopLocalReply(); },
        }} />
    </div>
    <p className="ai-privacy"><ShieldCheck size={15} />Prompts stay on this device. Recent chats and drafts stay in this tab. Small models can make mistakes and can’t browse the web.</p>
  </section>;
}
