import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Cpu, Download, FolderOpen, HardDrive, Monitor, Power, Trash2, X } from 'lucide-react';
import { CPU_MODEL_FILE, CPU_MODEL_URL, CPU_PART_COUNT, removeCPUModel, savedCPUParts } from '../lib/cpuModel';
import { canUseCPU, checkGraphics, type Backend } from '../lib/localAISupport';
import type { LoadOptions, LocalAIState } from '../lib/localAI';

type Props = {
  active: boolean;
  onBackend: (backend: Backend) => void;
  thinking: boolean;
  onThinking: (enabled: boolean) => void;
  model: LocalAIState;
  onLoad: (options: LoadOptions) => void;
  onUnload: () => void;
  error: string;
  setError: (error: string) => void;
  onSampleTour?: () => void;
};

export default function LocalModelPanel({
  active, model, onBackend, onLoad, onUnload, thinking, onThinking, error, setError, onSampleTour,
}: Props) {
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  const [cpuSupported] = useState(canUseCPU);
  const [graphics, setGraphics] = useState<Awaited<ReturnType<typeof checkGraphics>>>();
  const [choice, setChoice] = useState<Backend>();
  const [saved, setSaved] = useState<number | null>();
  const [removing, setRemoving] = useState(false);
  const [removed, setRemoved] = useState(false);
  const { status, progress, busy } = model;

  useEffect(() => {
    if (!active) return;
    let current = true;
    void checkGraphics().then(value => { if (current) setGraphics(value); });
    return () => { current = false; };
  }, [active]);
  useEffect(() => {
    if (model.backend) setChoice(model.backend);
    if (status !== 'idle') { setError(''); setRemoved(false); }
    if (status === 'loading') { setSaved(undefined); return; }
    if (!active) return;
    let current = true;
    const refresh = () => void savedCPUParts().then(count => { if (current) setSaved(count); });
    refresh();
    window.addEventListener('focus', refresh);
    return () => { current = false; window.removeEventListener('focus', refresh); };
  }, [active, model.backend, status, setError]);

  const gpuSupported = graphics === 'f16' || graphics === 'f32';
  const backend = model.backend ?? choice ?? (gpuSupported && !saved ? 'gpu' : 'cpu');
  useEffect(() => { onBackend(backend); }, [backend, onBackend]);
  const cpu = backend === 'cpu';
  const complete = saved === CPU_PART_COUNT;
  const checking = saved === undefined || (!choice && !saved && !graphics);
  const supported = cpu ? cpuSupported : gpuSupported;
  const name = cpu ? 'Qwen3 0.6B' : 'Qwen2.5 0.5B';
  const size = cpu ? '400 MB' : '300 MB';
  const local = cpu && complete;
  const action = local ? 'Load saved model' : cpu && saved ? 'Resume download' : 'Download free model';
  const canDownload = local || !cpu || typeof DecompressionStream !== 'undefined';

  function select(value: Backend) {
    setChoice(value);
    setError('');
    setRemoved(false);
  }

  async function removeSaved() {
    setRemoving(true);
    try {
      if (!await removeCPUModel()) {
        setError('Another tab is saving this model. Let it finish or cancel that download before removing it.');
        return;
      }
      setSaved(0);
      setRemoved(true);
      setError('');
    } catch { setError('Could not remove the saved model. Check your browser’s site storage settings.'); }
    finally { setRemoving(false); }
  }

  return <aside className="ai-model-panel" aria-label="On-device model" data-status={status}>
    {status === 'idle' ? <>
      <div className="ai-processor" role="group" aria-label="Run AI on">
        <button aria-pressed={cpu} onClick={() => select('cpu')}><Cpu size={16} />CPU</button>
        <button aria-pressed={!cpu} onClick={() => select('gpu')}><Monitor size={16} />WebGPU</button>
      </div>
      <div className="ai-model-specs" id={id + '-specs'}>
        <strong>{name}</strong>
        <span>{local ? 'Saved on this device' : `~${size} download`} · ~1&nbsp;GB&nbsp;RAM</span>
      </div>
      {!window.isSecureContext ? <p role="status">Open this site over HTTPS to use local AI.</p>
        : !supported && (cpu || graphics) ? <p role="status">{cpu ? 'CPU mode needs WebAssembly SIMD and Web Workers. Try updating your browser.' :
          'WebGPU is unavailable in this browser.'} {!cpu && cpuSupported && <button className="ai-inline" onClick={() => select('cpu')}>Use CPU</button>}</p>
        : !canDownload ? <p role="status">This browser cannot unpack model downloads. Choose a local file instead.</p> : null}
      <div className="ai-model-actions">
        <button className="primary-button" aria-describedby={id + '-specs'} disabled={checking || !supported || !canDownload || removing}
          onClick={() => onLoad(cpu ? { backend, source: complete ? 'saved' : 'download' } : { backend: 'gpu' })}>
          {local ? <Power size={16} /> : <Download size={16} />}{action}
        </button>
        {cpu && <button className="secondary-button" disabled={!cpuSupported || removing} onClick={() => file.current?.click()}><FolderOpen size={16} />Use local file</button>}
      </div>
      {cpu && <input ref={file} type="file" accept=".gguf" aria-label="Choose GGUF file" hidden onChange={event => {
        const selected = event.target.files?.[0];
        event.target.value = '';
        if (selected) onLoad({ backend: 'cpu', source: selected });
      }} />}
    </> : <>
      <div className="ai-engine-state">
        <strong role="status">{status === 'ready' ? <><CheckCircle2 size={18} />Ready on this device</> : 'Loading model'}</strong>
        <span>{name} · {cpu ? 'CPU' : 'WebGPU'}{cpu && complete && model.source !== 'file' ? ' · Saved' : ''}</span>
      </div>
      {status === 'loading' && <div className="ai-download-progress">
        <label htmlFor={id + '-progress'}><span>{cpu ? model.detail : 'Preparing WebGPU'}</span> {Math.round(progress * 100)}%</label>
        <progress id={id + '-progress'} value={progress} max={1} />
      </div>}
      <button className="secondary-button" disabled={busy} onClick={onUnload}>
        {status === 'loading' ? <><X size={16} />{model.source === 'download' ? 'Cancel download' : 'Cancel loading'}</> : <><Power size={16} />Unload model</>}
      </button>
    </>}
    {status === 'ready' && <div className="ai-reply-options">
      {cpu && <label>
        <input type="checkbox" checked={thinking} disabled={busy} onChange={event => onThinking(event.target.checked)} />
        Think before replying
      </label>}
      <p>{cpu && (thinking ? 'Turn this off for faster replies. ' : 'Faster replies are on. ')}Double-check important facts and calculations.</p>
    </div>}
    {error && <div className="ai-local-error" role="alert">
      <p>{error}</p>
      {onSampleTour && <button className="ai-inline" onClick={onSampleTour}>Open sample tour</button>}
    </div>}
    {cpu && model.source !== 'file' && !!saved && !complete && <p className="ai-cache-status"><HardDrive size={15} />
      {saved} of {CPU_PART_COUNT} parts saved</p>}
    {cpu && status === 'idle' && saved === null && <p>Browser storage is unavailable. You can still use the model in this session.</p>}
    {cpu && status === 'ready' && model.source === 'download' && saved !== undefined && !complete && <p>Storage was full or unavailable. The model still works until you unload it or close this tab.</p>}
    {removed && <p role="status">Saved model removed. Your chats are unchanged.</p>}
    {status === 'idle' && <details className="ai-model-info">
      <summary>Model details<ChevronDown size={15} /></summary>
      {cpu ? <>
        <p>CPU uses WebAssembly and can be slower than WebGPU. The download comes from npm in five verified parts. Your browser can save them for offline use.</p>
        <p>After loading, the model counts tokens (pieces of words) on your device. Each prompt can use up to 1,400 tokens.</p>
        <p>Choose the exact {CPU_MODEL_FILE} file. It stays on your device and won’t be copied into site storage.</p>
        <p><a href={CPU_MODEL_URL} target="_blank" rel="noopener noreferrer">Download GGUF from Hugging Face (397 MB)</a></p>
        {!!saved && <button className="ai-inline" disabled={removing} onClick={() => void removeSaved()}><Trash2 size={15} />Remove saved model</button>}
      </> : <p>WebGPU uses your graphics processor. Model files come from Hugging Face and MLC and may be cached by your browser. If they won’t load, try CPU.</p>}
      <p><a href="/local-ai-notices.txt" target="_blank" rel="noopener noreferrer">Model and runtime licenses</a></p>
    </details>}
  </aside>;
}
