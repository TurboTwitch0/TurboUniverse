import { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import AIChatPane from './AIChatPane';
import { readActivitySessions, saveActivitySessions } from '../lib/aiSessions';
import './ai-demo.css';

const modes = [
  { id: 'chat', title: 'Chat', hint: 'Make room for curiosity.', prompt: 'Help me plan a productive afternoon.', sample: 'A productive afternoon can start with one small win:\n\n1. Pick the one task that matters most.\n2. Work on it for 25 minutes, then take a short break.\n3. Leave a little room for something you enjoy.\n\nWhat would you put first on your list?' },
  { id: 'writing', title: 'Writing', hint: 'Find the words. Make them yours.', prompt: 'Draft a friendly invitation to a study group.', sample: 'Hey everyone! Want to study together this week? Bring one topic you want to practice and one question to share. We can review the tricky parts, take a short break, and quiz each other at the end. Let me know what time works for you!' },
  { id: 'studying', title: 'Studying', hint: 'Turn a big topic into a small next step.', prompt: 'Give me a practice quiz about the water cycle.', sample: 'Water cycle practice\n\n1. What turns liquid water into water vapor?\n2. What happens when water vapor cools into droplets?\n3. What is rain or snow falling from clouds called?\n\nTry first, then check: 1. Evaporation. 2. Condensation. 3. Precipitation.' },
  { id: 'coding', title: 'Coding', hint: 'Think it through, one line at a time.', prompt: 'Show a JavaScript function that adds two numbers.', sample: 'function add(a, b) {\n  return a + b;\n}\n\nadd(2, 3); // 5\n\nThe function receives two numbers and returns their sum. Try a negative number next: add(-2, 3) returns 1.' },
  { id: 'brainstorming', title: 'Brainstorming', hint: 'Give your next idea somewhere to start.', prompt: 'Help me brainstorm names for a space club.', sample: 'Space club name ideas\n\n• Orbit Crew\n• The Curiosity Constellation\n• Beyond the Blue\n• Starlight Society\n• Mission: What If?\n\nPick a mood first: playful, adventurous, or thoughtful. Then try your favorite name out loud.' },
] as const;

type ModeId = typeof modes[number]['id'];
type Message = { id: number; role: 'user' | 'sample'; content: string };
const SESSION_KEY = 'turbo-sample-ai-sessions';

export default function AIDemo({ active = true }: { active?: boolean }) {
  const [sessions] = useState(() => readActivitySessions(SESSION_KEY, ['user', 'sample'] as const));
  const saved = sessions.get('chat');
  const [modeId, setModeId] = useState<ModeId>('chat');
  const [prompt, setPrompt] = useState(() => saved?.prompt || '');
  const [messages, setMessages] = useState<Message[]>(() => saved?.messages || []);
  const input = useRef<HTMLTextAreaElement>(null);
  const nextId = useRef(1 + Math.max(-1, ...[...sessions.values()].flatMap(session => session.messages.map(message => message.id))));
  const mode = modes.find(item => item.id === modeId)!;
  useEffect(() => {
    sessions.set(modeId, { messages, prompt });
    const timer = window.setTimeout(() => saveActivitySessions(SESSION_KEY, sessions), 250);
    return () => window.clearTimeout(timer);
  }, [modeId, messages, prompt]);
  useEffect(() => {
    const save = () => saveActivitySessions(SESSION_KEY, sessions);
    window.addEventListener('pagehide', save);
    return () => { window.removeEventListener('pagehide', save); save(); };
  }, []);

  function chooseMode(id: ModeId) {
    if (id === modeId) return;
    sessions.set(modeId, { messages, prompt });
    const previous = sessions.get(id);
    setModeId(id);
    setMessages(previous?.messages || []);
    setPrompt(previous?.prompt || '');
  }

  function send(text: string) {
    const question = text.trim();
    if (!question) return;
    const reply = question === mode.prompt ? mode.sample
      : `This demo cannot generate a custom answer. Here is a prewritten ${mode.title.toLowerCase()} example you can explore instead:\n\n${mode.sample}`;
    const userId = nextId.current++;
    const sampleId = nextId.current++;
    setMessages(current => [...current, { id: userId, role: 'user', content: question }, { id: sampleId, role: 'sample', content: reply }]);
    setPrompt('');
    input.current?.focus();
  }

  return <section className="ai-section content-section" aria-label="Sample tour">
    <div className="ai-workspace">
      <aside className="ai-notice">
        <BookOpen size={24} />
        <strong>Demo · prewritten replies</strong>
        <p>This preview does not generate AI answers or search the web. Pick a starter to see a sample for each activity.</p>
        <p>No download or API key needed. Your prompts stay on this device.</p>
      </aside>
      <AIChatPane active={active} activities={modes} activity={mode} choose={item => chooseMode(item.id)}
        messages={messages} prompt={prompt} input={input} onChange={setPrompt} onSend={send}
        onClear={() => { setMessages([]); setPrompt(''); }} />
    </div>
  </section>;
}
