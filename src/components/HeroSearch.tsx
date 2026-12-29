import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, ChevronRight, Search, X } from 'lucide-react';
import { discoverProjects } from '../discovery';
import { getLinkCheck } from '../linkChecks';
import type { Project } from '../projectCollection';
import type { ThemeMode } from '../theme';
import { ProjectCover } from './ProjectArt';

type Props = {
  projects: Project[];
  mode: ThemeMode;
  loading: boolean;
  error: string;
  onSelect: (project: Project) => void;
  onSearch: (query: string) => void;
};

export default function HeroSearch({ projects, mode, loading, error, onSelect, onSearch }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const listId = useId();
  const expanded = open && !!query.trim();
  const matches = useMemo(() => query.trim() ? discoverProjects(projects, {
    search: query, filter: 'all', category: 'all', sort: 'original', savedIds: [],
  }) : [], [projects, query]);
  const suggestions = matches.slice(0, 4);
  const active = suggestions.findIndex(project => project.id === activeId);

  useLayoutEffect(() => {
    if (!expanded || !popup.current) return;
    if (active === -1) popup.current.scrollTop = 0;
    const selected = popup.current.querySelector('[aria-selected="true"]');
    (selected ?? popup.current).scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [expanded, active, suggestions.length]);

  function dismiss() {
    setOpen(false);
    setActiveId(null);
  }

  function preview(project: Project) {
    dismiss();
    // Return to the input when the dialog closes, even on touch browsers.
    input.current?.focus({ preventScroll: true });
    onSelect(project);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      dismiss();
    } else if (event.key === 'Enter' && active !== -1) {
      event.preventDefault();
      preview(suggestions[active]);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && query.trim()) {
      event.preventDefault();
      setOpen(true);
      if (!suggestions.length) return;
      const next = event.key === 'ArrowDown' ? (active + 1) % suggestions.length : active <= 0 ? suggestions.length - 1 : active - 1;
      setActiveId(suggestions[next].id);
    }
  }

  return <form className="hero-search" role="search" aria-label="Find a world" onSubmit={event => {
    event.preventDefault();
    onSearch(query.trim());
  }}>
    <div className="hero-search-box">
      <Search size={21} aria-hidden="true" />
      <input ref={input} type="search" role="combobox" aria-label="Search websites and apps" autoComplete="off"
        aria-expanded={expanded} aria-controls={expanded ? listId : undefined} aria-autocomplete="list"
        aria-activedescendant={active < 0 ? undefined : `${listId}-${active}`}
        placeholder="Search websites and apps" enterKeyHint="search" maxLength={200} value={query}
        onChange={event => { setQuery(event.target.value); setActiveId(null); setOpen(true); }}
        onClick={() => setOpen(true)} onKeyDown={handleKey} onBlur={dismiss} />
      {query && <button type="button" className="hero-search-clear" aria-label="Clear home search" onClick={() => {
        setQuery(''); dismiss(); input.current?.focus();
      }}><X size={18} /></button>}
      <button type="submit" className="hero-search-submit" aria-label="Search the collection">
        <span>Search</span><ArrowRight size={19} />
      </button>
    </div>
    {expanded && <div className="hero-suggestions" ref={popup} onMouseDown={event => event.preventDefault()}>
      <div className="suggestions-summary" role="status">
        {loading ? 'Loading the collection…' : error ? 'Collection unavailable. Search to retry.' :
          !matches.length ? 'No matches. Try a different name or category.' :
          <>{matches.length === 1 ? '1 result' : `${matches.length} results`}<span>Choose a world to preview</span></>}
      </div>
      <ul id={listId} role="listbox" aria-label="Matching worlds">
        {suggestions.map((project, index) => <li role="option" id={`${listId}-${index}`} key={project.id}
          aria-selected={index === active} onClick={() => preview(project)}>
          <ProjectCover project={project} mode={mode} />
          <div><strong>{project.title}</strong>
            <small>{project.status === 'setup-pending' ? 'Setup pending' : getLinkCheck(project.url)?.label ??
              `${project.type === 'app' ? 'App' : 'Website'} · ${project.category}`}</small>
          </div>
          <ChevronRight size={18} aria-hidden="true" />
        </li>)}
      </ul>
    </div>}
  </form>;
}
