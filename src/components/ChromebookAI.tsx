import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ChevronDown, Laptop, X } from 'lucide-react';
import { canUseCPU, checkGraphics } from '../lib/localAISupport';
import LocalAIChat from './LocalAIChat';
import './chromebook-ai.css';

async function browserReport() {
  if (!window.isSecureContext) return 'Open TurboUniverse over HTTPS to use local AI.';
  const cpu = canUseCPU();
  const graphics = await checkGraphics();
  const gpu = graphics === 'f16' || graphics === 'f32';
  if (cpu && gpu) return 'CPU and WebGPU are available. WebGPU can generate faster replies.';
  if (cpu) return 'CPU is available. This browser can run local AI without WebGPU.';
  if (gpu) return 'WebGPU is available. CPU mode needs a browser with WebAssembly SIMD.';
  return 'Neither CPU mode nor WebGPU is available here. Check your browser version and device settings, or try the prewritten example below.';
}

export default function ChromebookAI({ active = true }: { active?: boolean }) {
  const [report, setReport] = useState('');
  const [checking, setChecking] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (active) title.current?.focus({ preventScroll: true });
  }, [active]);

  async function checkBrowser() {
    setChecking(true);
    setReport(await browserReport());
    setChecking(false);
  }

  function focusWorkspace() {
    workspace.current?.scrollIntoView({ block: 'start' });
    workspace.current?.focus({ preventScroll: true });
  }

  return <section className="chromebook-ai content-section" aria-labelledby="chromebook-ai-title">
    <header className="ai-studio-head">
      <h1 id="chromebook-ai-title" ref={title} tabIndex={-1}>AI <span>(Chromebooks)</span></h1>
      <button className="secondary-button" disabled={checking} onClick={() => void checkBrowser()} title="Check compatibility without downloading a model">
        <Laptop size={17} />{checking ? 'Checking browser…' : report ? 'Check this browser again' : 'Check this browser'}
      </button>
    </header>
    <div role="status" aria-live="polite" className="cbai-check-result">
      {(checking || report) && <>
        <div><strong>{checking ? 'Checking without downloading a model…' : report}</strong>
          <p>Free memory and your organization’s settings can still affect loading.</p>
        </div>
        <button className="ai-inline" onClick={focusWorkspace}>Find your starting point<ArrowDown size={16} /></button>
        {!checking && <button aria-label="Dismiss browser check" onClick={() => { setReport(''); title.current?.focus({ preventScroll: true }); }}><X size={17} /></button>}
      </>}
    </div>
    <div className="cbai-workspace" id="chromebook-ai-workspace" ref={workspace} tabIndex={-1} role="group" aria-label="On-device AI workspace">
      <LocalAIChat embedded active={active} />
    </div>
    <details className="cbai-sample-tour">
      <summary>Sample tour · prewritten example<ChevronDown size={16} /></summary>
      <strong>Example prompt</strong><p>Help me make a simple study plan.</p>
      <strong>Prewritten example reply</strong><p>Pick one topic. Spend 20 minutes reviewing it, then try a practice question without your notes. Take a short break and choose the next small step.</p>
    </details>
  </section>;
}
