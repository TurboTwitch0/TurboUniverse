import { readCPUModel, type CPUModelSource } from './cpuModel.ts';
import { canUseCPU, checkGraphics, type Backend } from './localAISupport.ts';
import { fitConversation, type CountTokens } from './aiPrompt.ts';
export { getLocalPromptError, LOCAL_AI_INPUT_MAX_BYTES } from './aiPrompt.ts';

export const LOCAL_AI_MODEL = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';
const FLOAT32_MODEL = 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC';
const LOAD_TIMEOUT_MS = 5 * 60 * 1000;
const REPLY_TIMEOUT_MS = 90 * 1000;

export type LocalMessage = { role: 'user' | 'assistant'; content: string };
export type LoadOptions = { backend: 'gpu' } | { backend: 'cpu'; source: CPUModelSource };
export type LocalEngine = {
  countTokens?: CountTokens;
  generate(
    messages: (LocalMessage | { role: 'system'; content: string })[],
    signal: AbortSignal,
    onToken: (token: string, promptProgress?: number) => void,
    think: boolean,
  ): Promise<'limit' | undefined>;
};
export type LocalAIState = {
  status: 'idle' | 'loading' | 'ready';
  progress: number;
  busy: boolean;
  backend?: Backend;
  source?: 'download' | 'saved' | 'file';
  detail?: string;
  countTokens?: CountTokens;
};
type ProgressCallback = (progress: number, text: string) => void;
type Loading = {
  id: number;
  source: LocalAIState['source'];
  promise: Promise<void>;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};
type Generation = {
  controller: AbortController;
  stopped: boolean;
  text: string;
  cancel: (error: Error) => void;
  stop: () => void;
};

let lifecycle = 0;
let lifetime: AbortController | null = null;
let engine: LocalEngine | null = null;
let loading: Loading | null = null;
let generation: Generation | null = null;
let state: LocalAIState = { status: 'idle', progress: 0, busy: false };
const subscribers = new Set<(state: LocalAIState) => void>();

export function getLocalAIState() { return state; }
export function subscribeLocalAI(listener: (state: LocalAIState) => void) {
  subscribers.add(listener);
  listener(state);
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size) unloadLocalAI();
  };
}

function updateState(status: LocalAIState['status'], progress = 0, backend = state.backend, detail?: string) {
  const source = loading?.source ?? state.source;
  state = { status, progress, busy: !!generation };
  if (status !== 'idle') { state.backend = backend; state.source = source; }
  if (detail) state.detail = detail;
  if (status === 'ready' && !generation && engine?.countTokens) state.countTokens = engine.countTokens;
  for (const listener of subscribers) listener(state);
}

function cancelled() {
  return new DOMException('Local AI was cancelled.', 'AbortError');
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function release(error: Error) {
  lifecycle += 1;
  if (loading) {
    clearTimeout(loading.timer);
    loading.reject(error);
    loading = null;
  }
  if (generation) {
    generation.stopped = true;
    generation.cancel(error);
    generation.controller.abort();
    generation = null;
  }
  engine = null;
  lifetime?.abort();
  lifetime = null;
  updateState('idle');
}

async function startGPU(signal: AbortSignal, progress: ProgressCallback): Promise<LocalEngine> {
  const graphics = await checkGraphics();
  signal.throwIfAborted();
  if (graphics === 'unsupported') {
    throw new Error('This browser does not support WebGPU. Choose CPU to run the model without a graphics adapter.');
  }
  if (graphics === 'unavailable') {
    throw new Error('Your browser could not access a compatible graphics device. Choose CPU or enable hardware acceleration.');
  }
  const model = graphics === 'f16' ? LOCAL_AI_MODEL : FLOAT32_MODEL;
  const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');
  signal.throwIfAborted();
  const worker = new Worker(new URL('./local-ai.worker.ts', import.meta.url), { type: 'module' });
  signal.addEventListener('abort', () => worker.terminate(), { once: true });
  worker.addEventListener('error', () => {
    if (!signal.aborted) release(new Error('Local AI stopped unexpectedly. Reload the model and try again.'));
  });
  const runtime = await CreateWebWorkerMLCEngine(worker, model, {
    initProgressCallback: report => progress(report.progress, report.text),
  }, { context_window_size: 2048 });
  return {
    async generate(messages, stop, onToken) {
      const interrupt = () => runtime.interruptGenerate();
      stop.addEventListener('abort', interrupt, { once: true });
      let limited = false;
      try {
        const chunks = await runtime.chat.completions.create({ messages, max_tokens: 192, temperature: 0.7, stream: true });
        for await (const chunk of chunks) {
          if (stop.aborted) break;
          const token = chunk.choices[0]?.delta.content;
          if (token) onToken(token);
          if (chunk.choices[0]?.finish_reason === 'length') limited = true;
        }
      } finally { stop.removeEventListener('abort', interrupt); }
      return limited ? 'limit' : undefined;
    },
  };
}

async function startModel(options: LoadOptions, signal: AbortSignal, progress: ProgressCallback) {
  if (!window.isSecureContext) throw new Error('Local AI requires a secure connection. Open this site with HTTPS.');
  if (options.backend === 'gpu') return startGPU(signal, progress);
  if (!canUseCPU()) throw new Error('CPU mode needs a browser with WebAssembly SIMD, Web Workers and secure file checks.');
  const model = await readCPUModel(options.source, signal, (fraction, message) => progress(fraction * 0.94, message));
  signal.throwIfAborted();
  progress(0.95, 'Starting the CPU model');
  const { startCPU } = await import('./cpuEngine.ts').catch(() => {
    throw new Error('The CPU runtime couldn’t load. Connect to this site and reload the page. Verified model parts are kept when storage is available.');
  });
  return startCPU(model, signal);
}

/** Only an explicit choice may start a download. Never fall back by fetching a second model. */
export function loadLocalAI(onProgress: ProgressCallback, options: LoadOptions = { backend: 'gpu' }): Promise<void> {
  if (engine) {
    onProgress(1, 'Local AI is ready.');
    return Promise.resolve();
  }
  if (loading) return loading.promise;

  const id = ++lifecycle;
  lifetime = new AbortController();
  const { signal } = lifetime;
  let resolveLoad!: () => void;
  let rejectLoad!: (error: Error) => void;
  const promise = new Promise<void>((resolve, reject) => {
    resolveLoad = resolve;
    rejectLoad = reject;
  });
  const timeout = () => setTimeout(() => {
    if (loading?.id === id) release(new Error('Loading stalled. Check your connection and try again.'));
  }, LOAD_TIMEOUT_MS);
  const source = options.backend === 'gpu' ? 'download' : typeof options.source === 'string' ? options.source : 'file';
  const operation: Loading = { id, source, promise, reject: rejectLoad, timer: timeout() };
  loading = operation;
  const progress: ProgressCallback = (value, text) => {
    if (loading !== operation) return;
    // Slow connections can take longer than five minutes overall.
    clearTimeout(operation.timer);
    operation.timer = timeout();
    const fraction = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    updateState('loading', fraction, options.backend, text);
    onProgress(fraction, text);
  };
  void (async () => {
    try {
      progress(0, 'Checking your browser for local AI support…');
      const loaded = await startModel(options, signal, progress);
      if (signal.aborted) return;
      engine = loaded;
      updateState('ready', 1);
      onProgress(1, 'Local AI is ready.');
      if (loading === operation) loading = null;
      resolveLoad();
    } catch (error) {
      if (!signal.aborted) release(asError(error));
    } finally {
      clearTimeout(operation.timer);
    }
  })();
  return promise;
}

// A byte limit also bounds byte-level tokenization for emoji and other scripts.
function boundedText(value: string, maxCharacters: number, maxBytes: number): string {
  const encoder = new TextEncoder();
  let text = '';
  let bytes = 0;
  for (const character of value.slice(0, maxCharacters)) {
    const size = encoder.encode(character).length;
    if (bytes + size > maxBytes) break;
    text += character;
    bytes += size;
  }
  return text;
}

/** onText receives the accumulated reply, allowing the UI to replace its text. */
export async function generateLocalReply(
  messages: LocalMessage[],
  activity: string,
  onText: (text: string, partial?: 'limit' | 'stopped') => void,
  think = true,
): Promise<string> {
  const currentEngine = engine;
  if (!currentEngine) throw new Error('Download and load local AI before starting a conversation.');
  if (generation) throw new Error('Local AI is already replying. Stop the current reply first.');
  const id = lifecycle;
  let rejectCancelled!: (error: Error) => void;
  const interruption = new Promise<string>((_, reject) => { rejectCancelled = reject; });
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  const operation: Generation = {
    controller: new AbortController(),
    stopped: false,
    text: '',
    cancel: rejectCancelled,
    stop: () => {
      if (stopTimer) return;
      stopTimer = setTimeout(() => {
        if (generation === operation) release(new Error('The local model could not stop cleanly. Reload it to continue.'));
      }, state.backend === 'cpu' ? 10_000 : 3000);
    },
  };
  generation = operation;
  updateState('ready', 1);
  const replyTimeout = () => setTimeout(() => {
    if (generation === operation) release(new Error('Local AI took too long to reply. Reload the model and try a shorter message.'));
  }, REPLY_TIMEOUT_MS);
  let timer = replyTimeout();

  const reply = (async () => {
    try {
      const history = await fitConversation(messages, currentEngine.countTokens, operation.controller.signal);
      if (operation.stopped || id !== lifecycle) return operation.text;
      const context = boundedText(activity.trim(), 160, 160);
      const instruction = state.backend === 'cpu'
        ? 'You are a helpful assistant. Give short, accurate answers. If unsure, say so. You are offline.'
        : 'You are Turbo, a friendly assistant in Turbo Universe. Give brief, helpful, honest answers. You run locally and cannot browse or take actions.';
      const partial = await currentEngine.generate([
        {
          role: 'system',
          content: instruction + (context && context !== 'Chat' ? ` Help with ${context.toLowerCase()}.` : ''),
        },
        ...history,
      ], operation.controller.signal, (token, promptProgress) => {
        if (operation.stopped || id !== lifecycle) return;
        clearTimeout(timer);
        timer = replyTimeout();
        const detail = promptProgress !== undefined && promptProgress < 1
          ? 'Reading prompt… ' + Math.floor(promptProgress * 100) + '%'
          : undefined;
        if (detail !== state.detail) updateState('ready', 1, state.backend, detail);
        if (!token) return;
        operation.text += token;
        onText(operation.text);
      }, think);
      if (!operation.stopped && !operation.text.trim()) {
        throw new Error('Local AI returned an empty reply. Try asking a shorter question.');
      }
      if (partial && !operation.stopped && id === lifecycle) onText(operation.text, partial);
      return operation.text;
    } catch (error) {
      if (operation.stopped) return operation.text;
      throw error;
    }
  })();

  try {
    const text = await Promise.race([reply, interruption]);
    if (operation.stopped && text.trim() && id === lifecycle) onText(text, 'stopped');
    return text;
  } finally {
    clearTimeout(timer);
    clearTimeout(stopTimer);
    if (generation === operation) {
      generation = null;
      updateState('ready', 1);
    }
  }
}

export function stopLocalReply(): void {
  const operation = generation;
  if (!operation) return;
  operation.stopped = true;
  operation.controller.abort();
  operation.stop();
}

/** Cancel network and inference operations and release the active worker. */
export function unloadLocalAI(): void {
  release(cancelled());
}
