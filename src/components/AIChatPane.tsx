import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowDownToLine, ArrowUpRight, Calculator, ChevronDown, Maximize2, Minimize2, RotateCcw, Send, Sparkles, Square } from 'lucide-react';
import { CPU_INPUT_TOKENS, getLocalPromptError, LOCAL_AI_INPUT_MAX_BYTES, LOCAL_DRAFT_LIMIT, promptBytes, type CountTokens } from '../lib/aiPrompt';
import type { Backend } from '../lib/localAISupport';
import type { ChatMessage, ChatRole } from '../lib/aiSessions';
import AIReplyTools from './AIReplyTools';

type Message = ChatMessage<ChatRole>;
type Activity = { title: string; prompt: string; hint: string };
type Props<T extends Activity> = {
  active: boolean;
  activities: readonly T[];
  activity: T;
  choose: (activity: T) => void;
  messages: Message[];
  prompt: string;
  input: RefObject<HTMLTextAreaElement | null>;
  onChange: (text: string) => void;
  onSend: (text: string) => void;
  onClear: () => void;
  local?: {
    backend: Backend;
    countTokens?: CountTokens;
    ready: boolean;
    calculator: boolean;
    busy: boolean;
    stopping: boolean;
    detail?: string;
    error: string;
    onStop: () => void;
  };
};

function label(message: Message) {
  if (message.role === 'user') return 'You';
  if (message.role === 'sample') return 'Demo · sample reply';
  if (message.model === 'Calculator') return 'Local calculator';
  const reason = { limit: 'Reply limit reached', stopped: 'Stopped', error: 'Interrupted' };
  return 'On-device AI · ' + (message.model ?? 'Qwen2.5') + (message.partial ? ' · ' + reason[message.partial] : '');
}

function saveChat(activity: string, messages: Message[]) {
  const contents = messages.map(message => label(message) + '\n' + message.content).join('\n\n');
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'TurboUniverse-' + activity + '.txt';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Avoid tokenizing every keystroke or publishing counts from an older draft. */
function useTokenCount(text: string, count?: CountTokens) {
  const [last, setLast] = useState<{ text: string; tokens: number }>();
  useEffect(() => {
    if (!count || !text) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void count(text).then(tokens => { if (current) setLast({ text, tokens }); })
        .catch(() => { /* Sending still checks the limit using the active engine. */ });
    }, 160);
    return () => { current = false; window.clearTimeout(timer); };
  }, [text, count]);
  return !text ? 0 : last?.text === text ? last.tokens : undefined;
}

export default function AIChatPane<T extends Activity>({
  active, activities, activity, choose, messages, prompt, input, onChange, onSend, onClear, local,
}: Props<T>) {
  const id = useId();
  const [following, setFollowing] = useState(true);
  const conversation = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const wasExpanded = useRef(false);
  const expandLabel = expanded ? 'Exit expanded chat' : 'Expand chat';
  const busy = !!local?.busy;
  const ready = !local || local.ready || local.calculator;
  const tokens = useTokenCount(prompt.trim(), active ? local?.countTokens : undefined);
  const error = local && getLocalPromptError(prompt, local.backend, tokens);
  const [pasteWarning, setPasteWarning] = useState(false);
  const limit = local ? LOCAL_DRAFT_LIMIT : 2000;
  const note = pasteWarning
    ? `Nothing was pasted. Try a smaller section that fits within ${limit.toLocaleString('en-US')} characters.`
    : error || (local?.backend === 'cpu' && tokens !== undefined && tokens >= 500
      ? 'Long prompts can take several minutes on CPU. Try a shorter section for a faster reply.'
      : '');
  const latest = messages.at(-1)?.id;

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!active && expanded) { setExpanded(false); return; }
    if (modal) modal.showModal();
    if (active && (expanded || wasExpanded.current)) expandButton.current?.focus({ preventScroll: true });
    wasExpanded.current = expanded;
    if (!modal) return;
    // The on-screen keyboard can shrink the visual viewport without resizing the layout.
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport || viewport.scale !== 1) return;
      modal.style.top = viewport.offsetTop + 'px';
      modal.style.height = viewport.height + 'px';
    };
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    return () => {
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      modal.close();
    };
  }, [expanded, active]);
  useEffect(() => { if (local?.error) setExpanded(false); }, [local?.error]);
  useEffect(() => { setFollowing(true); }, [latest, activity.title]);
  useEffect(() => { setPasteWarning(false); }, [prompt, activity.title]);
  useEffect(() => {
    if (active && following && conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight;
  }, [messages, following, active, expanded]);

  function start() {
    if (!local) { onSend(activity.prompt); return; }
    onChange(activity.prompt);
    input.current?.focus();
  }

  function submit() {
    if (error || !ready || busy) { input.current?.focus(); return; }
    onSend(prompt);
  }

  const meter = local?.backend === 'gpu'
    ? `${promptBytes(prompt)} / ${LOCAL_AI_INPUT_MAX_BYTES.toLocaleString('en-US')} bytes`
    : local?.countTokens
      ? `${tokens ?? '…'} / ${CPU_INPUT_TOKENS.toLocaleString('en-US')} tokens`
      : `${prompt.length} / ${limit.toLocaleString('en-US')}`;

  const chat = <div className="ai-chat">
    {expanded && <div className="ai-expanded-title">
      <strong>{local ? 'Local AI' : 'Sample tour'}</strong>
      {!local ? <span>Prewritten replies</span> : local.ready || busy ? <span>Check important answers</span> :
        <button className="ai-inline" onClick={() => setExpanded(false)}>Model controls<Minimize2 size={15} /></button>}
    </div>}
    <div className="ai-chat-top">
      <div className="ai-modes" role="group" aria-label="Choose an AI activity">
        {activities.map(item => <button key={item.title} aria-pressed={activity.title === item.title} disabled={busy} onClick={() => choose(item)}>{item.title}</button>)}
      </div>
      <div className="ai-mode-picker">
        <select aria-label="Choose an AI activity" value={activity.title} disabled={busy} onChange={event => choose(activities[event.target.selectedIndex])}>
          {activities.map(item => <option key={item.title}>{item.title}</option>)}
        </select><ChevronDown size={16} aria-hidden="true" />
      </div>
      <div className="ai-chat-actions">
        {!!messages.length && <button disabled={busy} aria-label="Save chat as text" title="Save chat as text" onClick={() => saveChat(activity.title, messages)}><ArrowDownToLine size={17} /></button>}
        <button disabled={busy || (!messages.length && !prompt)} aria-label="Clear chat" title="Clear chat" onClick={() => { onClear(); input.current?.focus(); }}><RotateCcw size={15} /><span>Clear chat</span></button>
        {typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function' &&
          <button ref={expandButton} aria-label={expandLabel} title={expandLabel} onClick={() => setExpanded(!expanded)}>
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>}
      </div>
    </div>
    <div className="ai-messages" ref={conversation} role="log" tabIndex={messages.length ? 0 : undefined}
      aria-label={local ? 'Local AI conversation' : 'Demo conversation'}
      aria-live="polite" aria-relevant="additions text" aria-busy={busy}
      onScroll={event => {
        const element = event.currentTarget;
        setFollowing(element.scrollHeight - element.scrollTop - element.clientHeight < 60);
      }}>
      {messages.map(message => <article className={`ai-message ai-message-${message.role}`} key={message.id}>
        <strong>{label(message)}</strong>
        <p>{message.content || (busy && message.id === latest ? local?.detail || 'Thinking…' : 'Generation stopped.')}</p>
        {message.role !== 'user' && !!message.content.trim() &&
          <AIReplyTools text={message.content} label={`${message.role === 'sample' ? 'sample' : message.model === 'Calculator' ? 'calculator' : 'AI'} reply ${message.id + 1}`} disabled={busy && message.id === latest} />}
        {message.partial && message.id === latest && local?.ready && !prompt && !busy &&
          <button className="ai-inline" onClick={() => { onChange('Please continue your previous reply from where it stopped.'); input.current?.focus(); }}>
            Draft a follow-up<ArrowUpRight size={15} />
          </button>}
      </article>)}
    </div>
    {!messages.length && <div className="ai-welcome">
      <div className="ai-orbit" aria-hidden="true"><Sparkles size={26} strokeWidth={1.6} /></div>
      <h2>{activity.hint}</h2>
      {local && !local.ready && <p>Load a model to chat, or try a calculation like 12 × 8.</p>}
    </div>}
    {!following && !!messages.length && <button className="ai-scroll-latest" onClick={() => {
      setFollowing(true);
      conversation.current?.focus({ preventScroll: true });
    }}>Jump to latest reply</button>}
    {(!local || (!messages.length && !prompt.trim())) && <div className="ai-starters" aria-label="Starter prompts">
      <button disabled={busy} onClick={start}>{activity.prompt}<ArrowUpRight size={15} /></button>
    </div>}
    <form className="ai-composer" onSubmit={event => { event.preventDefault(); submit(); }}>
      <textarea aria-label="Your prompt" ref={input} value={prompt} onChange={event => onChange(event.target.value)}
        onPaste={event => {
          const { selectionStart, selectionEnd, value } = event.currentTarget;
          if (event.clipboardData.getData('text').length + value.length - (selectionEnd - selectionStart) > limit) {
            event.preventDefault();
            setPasteWarning(true);
          }
        }}
        onKeyDown={event => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
        aria-describedby={id + '-help' + (note ? ' ' + id + '-limit' : '')} aria-invalid={!!error}
        placeholder={local ? (ready ? 'Ask a question or describe your idea…' : 'Draft a prompt or try 12 × 8…') : 'Try a sample prompt…'}
        rows={2} maxLength={limit} disabled={busy} />
      {note && <p className="ai-prompt-limit" id={id + '-limit'} role="status">{note}</p>}
      <div className="ai-compose-actions">
        <span id={id + '-help'}>
          {meter}
          <span className="ai-keyboard-hint">Ctrl or ⌘ + Enter to send</span>
        </span>
        {local?.busy ? <button className="secondary-button" type="button" disabled={local.stopping} onClick={local.onStop}>
          <Square size={13} />{local.stopping ? 'Stopping reply…' : 'Stop reply'}
        </button> : <button className="primary-button" type="submit" disabled={!prompt.trim() || !!error || !ready}>
          {local?.calculator ? <>Calculate<Calculator size={15} /></> : <>{local ? 'Send prompt' : 'Try demo'}<Send size={15} /></>}
        </button>}
      </div>
    </form>
  </div>;
  return expanded ? <dialog ref={dialog} className="ai-chat-dialog" aria-modal="true" aria-label="Expanded chat"
    onCancel={event => { event.preventDefault(); setExpanded(false); }}>{chat}</dialog> : chat;
}
