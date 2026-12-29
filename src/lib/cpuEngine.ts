import { Wllama } from '@wllama/wllama';
import wasm from '@wllama/wllama/esm/wasm/wllama.wasm?url';
import compatWasm from '@wllama/wllama-compat/wasm/wllama.wasm?url';
import type { LocalEngine } from './localAI';

/** Wllama owns a dedicated worker. Both WASM variants are served by this site. */
export async function startCPU(model: Blob, lifetime: AbortSignal): Promise<LocalEngine> {
  lifetime.throwIfAborted();
  const runtime = new Wllama({ default: wasm }, {
    suppressNativeLog: true,
    logger: { log() {}, debug() {}, warn() {}, error() {} },
  });
  runtime.setCompat({ wasm: compatWasm });
  const dispose = () => { void runtime.exit().catch(() => {}); };
  lifetime.addEventListener('abort', dispose, { once: true });
  try {
    await runtime.loadModel([model], {
      // WASM checks Stop between batches. Keep each step short on slower devices.
      n_threads: 1, n_ctx: 2048, n_batch: 16, n_ubatch: 16, n_gpu_layers: 0,
      warmup: false, reasoning: true, reasoning_format: 'deepseek', reasoning_budget_tokens: 40,
      reasoning_budget_message: '\nGive only the final answer now.',
    });
    lifetime.throwIfAborted();
  } catch {
    // Loading can be cancelled before the worker has even been constructed.
    lifetime.removeEventListener('abort', dispose);
    dispose();
    lifetime.throwIfAborted();
    if (!navigator.onLine) throw new Error('The CPU runtime may be missing. Connect once to load it, then try the saved model again.');
    throw new Error('Could not start the CPU model. Close other tabs to free memory and check that this site can load WebAssembly.');
  }
  return {
    async countTokens(text) {
      return (await runtime.tokenize(text, { parseSpecial: false })).length;
    },
    async generate(messages, signal, onToken, think) {
      let limited = false;
      // Await the callback-based stream so aborts settle the same promise.
      await runtime.createChatCompletion({
        messages, stream: true, return_progress: true, max_tokens: 320, temperature: think ? 0 : 0.35,
        chat_template_kwargs: { enable_thinking: think }, abortSignal: signal,
        onData(chunk) {
          // Activity restarts the stall timer. Only answer text reaches the transcript.
          const progress = chunk.prompt_progress;
          const choice = chunk.choices?.[0];
          onToken(choice?.delta?.content ?? '', progress?.total ? progress.processed / progress.total : undefined);
          if (choice?.finish_reason === 'length') limited = true;
        },
      });
      return limited ? 'limit' : undefined;
    },
  };
}
