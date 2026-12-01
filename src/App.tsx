import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowDownToLine, ArrowRight, ArrowUpRight, Check, CirclePlay, Command, Compass, Download, Globe2, Layers3, LayoutGrid, Menu, MonitorSmartphone, Music2, Plus, Search, Smartphone, Sparkles, Star, Trash2, WifiOff, X } from 'lucide-react';
import ProjectDialog from './components/ProjectDialog';
import OwnerLogin from './components/OwnerLogin';
import { apiFetch, getOwnerKey, setOwnerKey, OWNER_SESSION_EXPIRED } from './api';
import AppearanceControls from './components/AppearanceControls';
import OrbitScene from './components/OrbitScene';
import PopularWorlds from './components/PopularWorlds';
import UpdateAnnouncement from './components/UpdateAnnouncement';
import { useAppearance } from './useAppearance';
import { HalloweenBanner, HalloweenScene } from './components/HalloweenDecor';
import { ChristmasLights, WinterBanner, WinterPageBackdrop, WinterScene } from './components/WinterAtmosphere';
import { useWinterAtmosphere } from './useWinterAtmosphere';
import ChristmasPlayer from './components/ChristmasPlayer';
import { getWorldPresentation } from './popularWorlds';
import { getCatalogDescription } from './catalogCopy';
import { discoverProjects, type DiscoverySort } from './discovery';
import { useWorldLinks } from './useWorldLinks';
import CopyWorldLink from './components/CopyWorldLink';
import LinkCheckNote from './components/LinkCheckNote';
import { getLinkCheck } from './linkChecks';
import SectionBoundary from './components/SectionBoundary';
import RecentWorlds from './components/RecentWorlds';
import PersonalLaunchpad from './components/PersonalLaunchpad';
import { useRecentWorlds } from './useRecentWorlds';
import UniverseShowcase from './components/UniverseShowcase';
import WorldStage from './components/WorldStage';
import { useSavedWorlds } from './useSavedWorlds';
import { useViewNavigation } from './useViewNavigation';
import type { View } from './navigation';
import RelatedWorlds from './components/RelatedWorlds';
import WorldImage from './components/WorldImage';
import { useDiscoveryState } from './useDiscoveryState';
import { isProjectCollection, type Project } from './projectCollection';
import { createProjectExport } from './projectExport';

const AIStudio = lazy(() => import('./components/AIStudio'));
const ChromebookAI = lazy(() => import('./components/ChromebookAI'));

type CollectionFocus = { origin: HTMLElement; section: HTMLElement; grid: HTMLElement | null; index: number; kind: 'saved' | 'recent'; context: string; ready: boolean };
type DiscoveryControl = 'search' | 'category' | 'sort' | 'active-filter' | 'all-worlds';
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const scrollBehavior = (): ScrollBehavior => document.documentElement.dataset.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
type Capabilities = { canManage: boolean; requiresLogin: boolean; maxUploadBytes: number; storage: string };
const PUBLIC_CAPABILITIES: Capabilities = { canManage: false, requiresLogin: false, maxUploadBytes: 4_000_000, storage: 'catalog' };

const story = [
  { number: '01', label: 'THE SPARK', title: 'It starts with a “what if.”', text: 'A blank page. An idea that won’t sit still. For Turbo, creating is a way to turn curiosity into something you can click, explore, and make your own.' },
  { number: '02', label: 'THE EXPANSION', title: 'One idea opens another world.', text: 'A website becomes a home base. A new app opens another door. Every experiment adds a different corner to a universe that keeps getting bigger.' },
  { number: '03', label: 'THE NEXT CHAPTER', title: 'Always building. Always Turbo.', text: 'This is where the worlds come together: every site, every app, every next idea. Explore what’s here, then come back for what happens next.' },
];

function Mark({ small = false }: { small?: boolean }) {
  return <span className={`brand-mark ${small ? 'small' : ''}`} aria-hidden="true"><svg viewBox="0 0 40 40" fill="none"><path d="M23 2 6 23h12l-2 15 18-23H22l1-13Z" fill="currentColor" /></svg></span>;
}

function ProjectArt({ project, mode, large = false }: { project: Project; mode: 'earth' | 'space'; large?: boolean }) {
  const scene = [...project.id].reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0, 0) % 6;
  const spaceScenes = ['cinematic-horizon', 'cinematic-nebula', 'space-03', 'space-04', 'space-05', 'space-06'];
  const earthScenes = ['earth-spring', 'earth-hero', 'earth-detail', 'earth-winter'];
  const image = project.coverUrl || (mode === 'space' ? getWorldPresentation(project)?.image : undefined) || `/images/${mode === 'earth' ? earthScenes[scene % earthScenes.length] : spaceScenes[scene]}.webp`;
  return <div className={`project-art cinematic-project-art ${large ? 'large' : ''}`}>
    <WorldImage src={image} fallbackSrc={mode === 'earth' ? '/images/earth-spring.webp' : '/images/cinematic-horizon.webp'} alt="" loading="lazy" decoding="async" width="1600" height="900" />
    <span className="project-art-shade" aria-hidden="true" />
    <div className="project-art-title"><span>{project.category}</span>{large ? <strong>{project.title}</strong> : <h3>{project.title}</h3>}<span>{project.type === 'app' ? 'AN APP BY TURBO' : 'A TURBO ORIGINAL'}</span></div>
  </div>;
}

function useDialogFocus(ref: React.RefObject<HTMLDivElement | null>, close: () => void, returnFocus?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('button, a[href], input')?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key !== 'Tab') return;
      const nodes = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]');
      if (!nodes?.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      const outside = !ref.current?.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || outside)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || outside)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', handler);
      queueMicrotask(() => {
        if (document.querySelector('[aria-modal="true"]')) return;
        const target = returnFocus?.current ?? previous;
        if (target?.isConnected && target !== document.body && target !== document.documentElement) target.focus({ preventScroll: true });
        else document.getElementById('main-content')?.focus({ preventScroll: true });
      });
    };
  }, [close, ref, returnFocus]);
}

function StoryFilm({ onClose }: { onClose: () => void }) {
  const [chapter, setChapter] = useState(0);
  const [playing, setPlaying] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setChapter(value => (value + 1) % story.length), 7000);
    return () => window.clearInterval(timer);
  }, [playing]);
  return <div className="dialog-backdrop film-backdrop" onClick={e => e.currentTarget === e.target && onClose()}>
    <div className="film-dialog" ref={ref} role="dialog" aria-modal="true" aria-labelledby="film-title">
      <div className="film-top"><span><Mark small /> TURBO ORIGINAL</span><button className="icon-button" onClick={onClose} aria-label="Close film"><X /></button></div>
      <div className="film-grain" />
      <div className="film-copy" key={chapter}><span className="eyebrow">CHAPTER {story[chapter].number} / {story[chapter].label}</span><h2 id="film-title">{story[chapter].title}</h2><p>{story[chapter].text}</p></div>
      <div className="film-controls"><button className="text-button" onClick={() => setPlaying(!playing)}>{playing ? 'Pause story' : 'Play story'}</button><div className="film-segments">{story.map((item, index) => <button aria-label={`Chapter ${item.number}`} aria-current={index === chapter ? 'step' : undefined} className={index === chapter ? 'active' : ''} key={item.number} onClick={() => setChapter(index)} />)}</div><span>{story[chapter].number} / 03</span></div>
    </div>
  </div>;
}

function ProjectDetails({ project, onClose, onDelete, editable, saved, onToggleSaved, mode, projects, onSelect, returnFocus }: { returnFocus: React.RefObject<HTMLElement | null>; projects: Project[]; onSelect: (project: Project) => void; project: Project; onClose: () => void; onDelete: (id: string) => Promise<void>; editable: boolean; saved: boolean; onToggleSaved: () => void; mode: 'earth' | 'space' }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const cancelRemoval = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    // Leave initial dialog focus on Close; only confirmation transitions move it.
    if (wasConfirming.current === confirm) return;
    wasConfirming.current = confirm;
    (confirm ? cancelRemoval.current : removeTrigger.current)?.focus({ preventScroll: true });
  }, [confirm]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useDialogFocus(ref, onClose, returnFocus);
  async function remove() {
    if (busy) return;
    setBusy(true); setError('');
    ref.current?.querySelector<HTMLButtonElement>('.detail-close')?.focus();
    try {
      await onDelete(project.id);
      if (mounted.current) onClose();
    } catch (cause) {
      if (mounted.current) { setError(cause instanceof Error ? cause.message : 'Could not remove project.'); setBusy(false); }
    }
  }
  return <div className="dialog-backdrop" onClick={e => e.target === e.currentTarget && onClose()}><div className="detail-dialog" ref={ref} role="dialog" aria-modal="true" aria-labelledby="project-detail-title">
    <button className="icon-button detail-close" aria-label="Close project" onClick={onClose}><X /></button>
    <ProjectArt project={project} mode={mode} large />
    <div className="detail-content"><div className="project-tags"><span className="project-tag">{project.type}</span><span>{project.category}</span></div><h2 id="project-detail-title">{project.title}</h2><p>{project.description || 'A new world in the Turbo universe. Open it and explore.'}</p>
      <LinkCheckNote url={project.url} />
      <div className="detail-actions">{project.url && <a className="primary-button" href={project.url} target="_blank" rel="noopener noreferrer">{project.status === 'setup-pending' ? 'View project on GitHub' : getLinkCheck(project.url)?.action ?? `Explore ${project.type === 'app' ? 'app' : 'website'}`}<ArrowUpRight size={18} /></a>}{project.fileUrl && <a className="secondary-button" href={project.fileUrl} download={project.fileName}><Download size={18} />Download project</a>}<button className="secondary-button" onClick={onToggleSaved} aria-pressed={saved}><Star size={16} fill={saved ? 'currentColor' : 'none'} />{saved ? 'World saved' : 'Save this world'}</button></div>
      <CopyWorldLink worldId={project.id} />
      <RelatedWorlds currentId={project.id} projects={projects} onSelect={onSelect} />
      {editable && <div className="detail-bottom">{confirm ? <div className="delete-confirm" role="group" aria-label={`Remove ${project.title} from your universe?`}><span>Remove from your universe?</span><button className="danger-button" disabled={busy} onClick={() => void remove()}>{busy ? 'Removing…' : 'Remove'}</button><button className="text-button" ref={cancelRemoval} disabled={busy} onClick={() => setConfirm(false)}>Cancel</button></div> : <><span>PART OF THE TURBO UNIVERSE</span><button className="text-button" ref={removeTrigger} onClick={() => setConfirm(true)}><Trash2 size={14} /> Remove project</button></>}{error && <p className="form-error" role="alert">{error}</p>}</div>}
    </div>
  </div></div>;
}

export default function App() {
  const { preferences, setPreferences, season, isHalloween, winterSeason } = useAppearance();
  const winter = useWinterAtmosphere(winterSeason, preferences.motion);
  const [halloweenHidden, setHalloweenHidden] = useState(false);
  const halloween = isHalloween && !halloweenHidden;
  const winterActive = winter.active && !halloween;
  useEffect(() => {
    const surface = document.querySelector('.app-shell') ?? document.documentElement;
    const color = getComputedStyle(surface).getPropertyValue('--theme-background').trim();
    if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [winterActive, preferences.mode, preferences.scheme, preferences.palette, season]);
  const [view, setView] = useViewNavigation();
  const [visitedAI, setVisitedAI] = useState(view === 'ai');
  useEffect(() => { if (view === 'ai') setVisitedAI(true); }, [view]);
  const [aiStarter, setAIStarter] = useState('');
  const [aiStarterRequest, setAIStarterRequest] = useState(0);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { filter, setFilter, search, setSearch, category, setCategory, sort, setSort } = useDiscoveryState();
  const [dialog, setDialog] = useState(false);
  const [film, setFilm] = useState(false);
  const { selected, unavailableWorld, openWorld: selectWorld, closeWorld: closeDetails } = useWorldLinks(projects, !loading && !error);
  const detailReturnFocus = useRef<HTMLElement | null>(null);
  const removedDetailOpener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const opener = removedDetailOpener.current;
    removedDetailOpener.current = null;
    if (opener && !opener.isConnected && (document.activeElement === document.body || document.activeElement === document.documentElement)
        && !document.querySelector('[aria-modal="true"]')) document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [projects]);
  const openWorld = useCallback((project: Project) => {
    if (!selected) detailReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    selectWorld(project);
  }, [selected, selectWorld]);
  const { recentIds, recordRecent, clearRecent } = useRecentWorlds();
  useEffect(() => { if (selected) recordRecent(selected.id); }, [selected, recordRecent]);
  const [mobileNav, setMobileNav] = useState(false);
  const [radioRequest, setRadioRequest] = useState(0);
  const [radioPlaying, setRadioPlaying] = useState(false);
  const radioRestoreRef = useRef<HTMLButtonElement>(null);
  const [installPrompt, setInstallPrompt] = useState<InstallEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [installed, setInstalled] = useState(window.matchMedia('(display-mode: standalone)').matches);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [toast, setToast] = useState('');
  const [capabilities, setCapabilities] = useState<Capabilities>(PUBLIC_CAPABILITIES);
  const [owner, setOwner] = useState(false);
  const [login, setLogin] = useState(false);
  const { savedIds, toggleSavedWorld } = useSavedWorlds();
  const editable = capabilities.canManage && (!capabilities.requiresLogin || owner);
  const installRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const sortRef = useRef<HTMLSelectElement>(null);
  const [collectionDestination, setCollectionDestination] = useState<DiscoveryControl | null>(null);
  const focusDiscoveryControl = useCallback((control: DiscoveryControl) => {
    const target = control === 'search' ? searchRef.current
      : control === 'category' ? categoryRef.current
      : control === 'sort' ? sortRef.current
      : control === 'all-worlds' ? filtersRef.current?.querySelector<HTMLButtonElement>('button')
      : filtersRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!target) return false;
    target.focus({ preventScroll: true });
    // Keep the focused control clear of the sticky header, including on phones.
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    return true;
  }, []);
  useLayoutEffect(() => {
    if (!collectionDestination) return;
    if (view === 'collection') focusDiscoveryControl(collectionDestination);
    setCollectionDestination(null);
  }, [collectionDestination, focusDiscoveryControl, view]);
  const pendingCollectionFocus = useRef<CollectionFocus | null>(null);
  const collectionFocusContext = JSON.stringify([view, filter, search, category, sort]);
  const [, finishCollectionFocus] = useState(0);
  useEffect(() => {
    const moved = (event: FocusEvent) => {
      if (pendingCollectionFocus.current && event.target !== pendingCollectionFocus.current.origin) pendingCollectionFocus.current = null;
    };
    document.addEventListener('focusin', moved);
    return () => document.removeEventListener('focusin', moved);
  }, []);
  useLayoutEffect(() => {
    const request = pendingCollectionFocus.current;
    if (!request) return;
    if (request.context !== collectionFocusContext) { pendingCollectionFocus.current = null; return; }
    if (!request.ready) return;
    pendingCollectionFocus.current = null;
    if (request.origin.isConnected || !request.section.isConnected || document.activeElement !== document.body) return;
    const cards = request.grid?.isConnected ? [...request.grid.querySelectorAll<HTMLElement>('.project-card')] : [];
    const next = request.kind === 'saved' && cards.length
      ? cards[Math.min(request.index, cards.length - 1)].querySelector<HTMLButtonElement>('.save-project-button')
      : request.kind === 'saved' ? request.section.querySelector<HTMLButtonElement>('.filter-empty button') : null;
    (next ?? request.section.querySelector<HTMLButtonElement>('[aria-label="Filter projects"] button[aria-pressed="true"]'))?.focus();
  });
  const captureCollectionFocus = (kind: CollectionFocus['kind']) => {
    const origin = document.activeElement, section = document.getElementById('projects');
    if (!(origin instanceof HTMLElement) || !section?.contains(origin)) return null;
    const grid = section.querySelector<HTMLElement>('.project-grid');
    const card = origin.closest<HTMLElement>('.project-card');
    if (kind === 'saved' && (!card || !origin.matches('.save-project-button'))) return null;
    if (kind === 'recent' && !origin.closest('.recent-worlds')) return null;
    const request: CollectionFocus = { origin, section, grid, index: card && grid ? [...grid.querySelectorAll('.project-card')].indexOf(card) : 0, kind, context: collectionFocusContext, ready: false };
    pendingCollectionFocus.current = request;
    return request;
  };
  const settleCollectionFocus = (request: CollectionFocus | null) => {
    if (request && pendingCollectionFocus.current === request) { request.ready = true; finishCollectionFocus(value => value + 1); }
  };

  const navigationRef = useRef<HTMLElement>(null);
  const navigationToggleRef = useRef<HTMLButtonElement>(null);
  const closeFilm = useCallback(() => setFilm(false), []);
  const closeInstall = useCallback(() => setShowInstall(false), []);
  const openCollectionControls = useCallback((control: DiscoveryControl) => {
    setView('collection');
    setMobileNav(false);
    setCollectionDestination(control);
  }, [setView]);
  const focusCollectionSearch = useCallback(() => openCollectionControls('search'), [openCollectionControls]);

  const projectsRequest = useRef<AbortController | null>(null);
  const loadProjects = useCallback(async () => {
    projectsRequest.current?.abort();
    const controller = new AbortController();
    projectsRequest.current = controller;
    try {
      const response = await fetch('/api/projects', { signal: controller.signal });
      if (!response.ok) throw new Error('Your universe couldn’t load. Check the connection and try again.');
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!isProjectCollection(data)) throw new Error('The collection response could not be read. Please try again.');
      setProjects(data.projects.map((project: Project) => {
        const presentation = getWorldPresentation(project);
        return presentation ? { ...project, title: presentation.displayTitle, description: presentation.description } : { ...project, description: getCatalogDescription(project) };
      })); setError('');
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load your universe.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
    return () => projectsRequest.current?.abort();
  }, [loadProjects]);
  useEffect(() => {
    let active = true;
    async function loadCapabilities() {
      try {
        const response = await fetch('/api/config', { cache: 'no-store' });
        if (!response.ok) return;
        const next: Capabilities = await response.json();
        if (typeof next.canManage !== 'boolean' || typeof next.requiresLogin !== 'boolean' || !Number.isFinite(next.maxUploadBytes) || next.maxUploadBytes <= 0) return;
        if (active) setCapabilities(next);
        const restoredKey = getOwnerKey();
        if (next.canManage && next.requiresLogin && restoredKey) {
          const authenticated = await apiFetch('/api/admin', { cache: 'no-store' });
          if (active && getOwnerKey() === restoredKey) setOwner(authenticated.ok);
        }
      } catch {
        // Public browsing stays available when management cannot be reached.
      }
    }
    const expired = () => {
      setOwner(false); setDialog(false); setLogin(false);
      setToast('Your owner session ended. Sign in again to manage the collection.');
    };
    window.addEventListener(OWNER_SESSION_EXPIRED, expired);
    void loadCapabilities();
    return () => { active = false; window.removeEventListener(OWNER_SESSION_EXPIRED, expired); };
  }, []);
  useEffect(() => {
    const install = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallEvent); };
    const ready = () => { setInstalled(true); setInstallPrompt(null); setShowInstall(false); setToast('TurboUniverse is ready on your home screen.'); };
    const online = () => { setOffline(false); void loadProjects(); };
    const disconnected = () => setOffline(true);
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('[aria-modal="true"]')) {
        event.preventDefault(); focusCollectionSearch();
      }
    };
    window.addEventListener('beforeinstallprompt', install); window.addEventListener('appinstalled', ready);
    window.addEventListener('online', online); window.addEventListener('offline', disconnected); window.addEventListener('keydown', shortcut);
    return () => { window.removeEventListener('beforeinstallprompt', install); window.removeEventListener('appinstalled', ready); window.removeEventListener('online', online); window.removeEventListener('offline', disconnected); window.removeEventListener('keydown', shortcut); };
  }, [loadProjects, focusCollectionSearch]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 4500); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => {
    if (!mobileNav) return;
    const destinations = navigationRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]');
    Array.from(destinations ?? []).find(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')?.focus({ preventScroll: true });
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      setMobileNav(false);
      navigationToggleRef.current?.focus({ preventScroll: true });
    };
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || navigationRef.current?.contains(target) || navigationToggleRef.current?.contains(target)) return;
      setMobileNav(false);
    };
    const wide = window.matchMedia('(min-width: 1201px)');
    const resize = () => { if (wide.matches) setMobileNav(false); };
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    wide.addEventListener('change', resize);
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', outside);
      wide.removeEventListener('change', resize);
    };
  }, [mobileNav]);

  const resetDiscovery = () => { setSearch(''); setFilter('all'); setCategory('all'); setSort('original'); };
  const navigate = (next: View) => { closeDetails(); setView(next); setMobileNav(false); resetDiscovery(); window.scrollTo({ top: 0, behavior: scrollBehavior() }); };
  const openAI = (prompt = '') => {
    setAIStarter(prompt);
    if (prompt) setAIStarterRequest(request => request + 1);
    navigate('ai');
  };
  const browseWorlds = ({ filter = 'all', category = 'all' }: { filter?: 'all' | 'website' | 'app' | 'saved'; category?: string }) => {
    closeDetails();
    setSearch('');
    setSort('original');
    setFilter(filter);
    setCategory(category);
    openCollectionControls(category === 'all' ? 'active-filter' : 'category');
  };
  const retryProjects = () => { setError(''); setLoading(true); void loadProjects(); };
  const retryCollection = () => {
    if (!focusDiscoveryControl('all-worlds')) document.getElementById('main-content')?.focus({ preventScroll: true });
    retryProjects();
  };
  const retryRefresh = () => {
    document.getElementById('main-content')?.focus({ preventScroll: true });
    retryProjects();
  };
  const explore = () => openCollectionControls('active-filter');
  const exportProjects = () => {
    const manifest = createProjectExport(projects, { sourceOrigin: window.location.origin, exportedAt: new Date().toISOString() });
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'turbo-universe-projects.json'; link.click(); URL.revokeObjectURL(url);
    const links = `${manifest.projects.length} project ${manifest.projects.length === 1 ? 'link' : 'links'}`;
    const references = manifest.uploadedProjectReferences.length;
    setToast(references ? `Exported ${links} and ${references} upload ${references === 1 ? 'reference' : 'references'}. File and cover contents are not included.` : `Exported ${links}.`);
  };
  const removeProject = async (id: string) => {
    const opener = detailReturnFocus.current;
    const response = await apiFetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Could not remove project. Please try again.');
    // A closed dialog may have restored this opener while its deletion was pending.
    if (opener && document.activeElement === opener) removedDetailOpener.current = opener;
    setProjects(current => current.filter(project => project.id !== id));
    await loadProjects(); setToast('Project removed from your universe.');
  };
  const toggleSaved = (project: Project) => {
    const focus = captureCollectionFocus('saved');
    void toggleSavedWorld(project.id).then(({ saved, persisted, full }) => {
      settleCollectionFocus(focus);
      if (full) { setToast('You’ve saved 1,000 worlds. Remove one before saving another.'); return; }
      setToast(saved ? (persisted ? `${project.title} saved on this device.` : `${project.title} saved for this visit.`)
        : persisted ? `${project.title} removed from saved worlds.` : `${project.title} removed for this visit. Your browser couldn’t update saved worlds on this device.`);
    }).catch(() => { settleCollectionFocus(focus); setToast('Saved worlds couldn’t be updated. Please try again.'); });
  };
  const clearRecentWorlds = () => {
    const focus = captureCollectionFocus('recent');
    void clearRecent().then(() => settleCollectionFocus(focus)).catch(() => { settleCollectionFocus(focus); setToast('Recent worlds couldn’t be cleared. Please try again.'); });
  };
  const savedCount = projects.filter(project => savedIds.includes(project.id)).length;
  const categories = [...new Set(projects.map(project => project.category))].sort((a, b) => a.localeCompare(b));
  const filtered = discoverProjects(projects, { filter, category, search, sort, savedIds });
  const resetDiscoveryAndFocus = () => {
    focusDiscoveryControl('all-worlds');
    resetDiscovery();
  };
  const hasFilters = !!search.trim() || category !== 'all' || filter !== 'all' || sort !== 'original';
  const websites = projects.filter(p => p.type === 'website').length;
  const apps = projects.filter(p => p.type === 'app').length;

  return <div className="app-shell" data-halloween={halloween ? 'true' : undefined} data-winter={winterActive ? 'true' : undefined} data-winter-snow={winter.snowRunning ? 'on' : 'off'}>
    {winterActive && <WinterPageBackdrop />}
    <a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault();
      const main = document.getElementById('main-content');
      main?.focus({ preventScroll: true });
      main?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    }}>Skip to content</a>
    <header className="site-header">{winterActive && <ChristmasLights />}<a href="#" className="brand" onClick={e => { e.preventDefault(); navigate('universe'); }} aria-label="TurboUniverse home"><Mark /><span>TURBO<span className="brand-light">UNIVERSE</span><sup>®</sup></span></a>
      <nav ref={navigationRef} className={mobileNav ? 'main-nav open' : 'main-nav'} aria-label="Main navigation" id="main-navigation"><button className={view === 'universe' ? 'active' : ''} aria-current={view === 'universe' ? 'page' : undefined} onClick={() => navigate('universe')}>The universe</button><button className={view === 'story' ? 'active' : ''} aria-current={view === 'story' ? 'page' : undefined} onClick={() => navigate('story')}>The story</button><button className={view === 'collection' ? 'active' : ''} aria-current={view === 'collection' ? 'page' : undefined} onClick={() => navigate('collection')}>My collection <span className="nav-count">{projects.length}</span></button><button className={view === 'ai' ? 'active' : ''} aria-current={view === 'ai' ? 'page' : undefined} onClick={() => openAI()}>AI studio</button><button className={`nav-chromebook-link ${view === 'chromebooks' ? 'active' : ''}`} aria-current={view === 'chromebooks' ? 'page' : undefined} title="AI (Chromebooks)" onClick={() => navigate('chromebooks')}><Sparkles size={13} />AI (Chromebooks)</button><a className="nav-foundry-link" href="/interface-foundry/" target="_blank" rel="noopener noreferrer" aria-label="Open Interface Foundry">Interface Foundry<ArrowUpRight size={13} /></a></nav>
      <div className="header-actions"><button className="icon-button header-radio-button" ref={radioRestoreRef} onClick={() => { setToast(''); setRadioRequest(current => current + 1); }} aria-label="Show Christmas radio" title={radioPlaying ? 'Christmas radio · music playing' : 'Christmas radio'}><Music2 size={18} />{radioPlaying && <span className="radio-playing-dot" aria-hidden="true" />}</button><button className="icon-button header-search-button" onClick={focusCollectionSearch} aria-label="Search all worlds" title="Search all worlds"><Search size={18} /></button>{editable ? <button className="add-project-button" onClick={() => setDialog(true)} disabled={offline}><Plus size={16} />Add project</button> : capabilities.canManage && <button className="add-project-button" onClick={() => setLogin(true)} disabled={offline}>Manage collection</button>}{editable && capabilities.requiresLogin && <button className="text-button owner-signout" onClick={() => { setOwnerKey(''); setOwner(false); setDialog(false); setToast('You’re signed out of collection management.'); }}>Sign out</button>}<button ref={navigationToggleRef} className="icon-button mobile-menu" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle navigation" aria-controls="main-navigation" aria-expanded={mobileNav}>{mobileNav ? <X /> : <Menu />}</button></div>
    </header>

    <UpdateAnnouncement />
    <div className="appearance-layout"><AppearanceControls preferences={preferences} onChange={setPreferences} season={season} winterPreferences={winter.preferences} onWinterChange={winter.setPreferences} winterActive={winterActive} /></div>
    {halloween && <HalloweenBanner onDismiss={() => setHalloweenHidden(true)} />}
    <div className={winterActive ? 'christmas-lounge' : 'christmas-radio-host'}>{winterActive && <WinterBanner snowEnabled={winter.preferences.snow} motionAllowed={winter.motionAllowed} onToggleSnow={() => winter.setPreferences(current => ({ ...current, snow: !current.snow }))} onDismiss={() => { winter.setPreferences(current => ({ ...current, display: 'off' })); document.querySelector<HTMLButtonElement>('.season-trigger')?.focus(); }} />}<ChristmasPlayer key="christmas-radio" seasonalVisible={winterActive} restoreRequest={radioRequest} onPlayingChange={setRadioPlaying} onHide={stillPlaying => { radioRestoreRef.current?.focus({ preventScroll: true }); setToast(stillPlaying ? 'Radio hidden. Music keeps playing; reopen it with the music button.' : 'Radio hidden. Reopen it with the music button.'); }} /></div>

    {offline && <div className="offline-banner" role="status"><WifiOff size={15} /> You’re offline. Browse your cached collection. Website links need an internet connection.</div>}

    {error && projects.length > 0 && <div className="world-link-notice" role="alert"><p>Couldn’t refresh the collection. Showing your last loaded worlds.</p><button className="text-button" onClick={retryRefresh}>Retry refresh<ArrowRight size={15} /></button></div>}

    {unavailableWorld && <div className="world-link-notice" role="status"><p>This world isn’t in the current collection.</p><button className="text-button" onClick={() => browseWorlds({})}>Browse worlds<ArrowRight size={15} /></button><button className="icon-button" aria-label="Dismiss unavailable world" onClick={closeDetails}><X size={17} /></button></div>}

    <main id="main-content" tabIndex={-1}>
      {view === 'universe' && <>
        <section className="hero cinematic-hero" aria-labelledby="hero-title">
          <div className="hero-cinema-grain" aria-hidden="true" />
          {halloween && <HalloweenScene />}
          {winterActive && <WinterScene />}
          <div className="hero-copy"><div className="eyebrow hero-eyebrow"><span className="hero-coordinate">{winterActive ? 'THE CHRISTMAS EDITION' : 'A WORLD OF IDEAS'}</span><span className="hero-eyebrow-line" /><span>BY TURBO</span></div><h1 id="hero-title" aria-label="TurboUniverse"><span className="hero-title-prefix">TURBO</span>UNIVERSE</h1><p className="hero-lead">{winterActive ? 'All your worlds. Wrapped in wonder.' : 'All your worlds. One place.'}</p><p className="hero-description">Find your next favorite website. Keep your worlds close.<br />Bring your ideas to life with free, on-device AI.</p><div className="hero-actions"><button className="primary-button" onClick={explore}>Find your next world <ArrowUpRight size={18} /></button><button className="film-button" onClick={() => setFilm(true)}><CirclePlay size={19} strokeWidth={1.4} /> The life of Turbo</button></div></div>
          <div className="hero-bottom"><span>01 / A UNIVERSE IN THE MAKING</span><button onClick={explore}>BEGIN EXPLORING <ArrowDown size={13} /></button><span className="hero-live"><span className="status-dot" /> {projects.length} WORLDS & COUNTING</span></div>
        </section>
        <PersonalLaunchpad projects={projects} savedIds={savedIds} recentIds={recentIds} onSelect={openWorld} onLaunch={recordRecent} onBrowseSaved={() => browseWorlds({ filter: 'saved' })} />
        <WorldStage projects={projects} savedIds={savedIds} mode={preferences.mode} onSelect={openWorld} onSave={toggleSaved} onCategory={category => browseWorlds({ category })} onLaunch={recordRecent} />
        <UniverseShowcase projects={projects} savedIds={savedIds} loading={loading && projects.length === 0} error={projects.length ? '' : error} onSelect={openWorld} onToggleSaved={toggleSaved} onBrowse={browseWorlds} onAI={openAI} onRetry={retryProjects} />
        <section className="neptune-section content-section" aria-labelledby="neptune-title"><div className="neptune-copy"><div className="section-kicker"><span className="short-line" /> THE TURBO SYSTEM</div><h2 id="neptune-title">A little gravity.<br /><span>A lot of possibility.</span></h2><p>Every idea needs a place to land. This is where Turbo’s experiments become worlds of their own—places to connect, play, learn, and see what’s next.</p><p className="neptune-invitation">Pick a world in orbit, or let curiosity choose for you.</p><div className="neptune-coordinate"><span>INSPIRED BY NEPTUNE</span><span>IMAGINATION HAS NO OUTER LIMIT.</span></div></div><OrbitScene projects={projects} onSelect={openWorld} /></section>
        <PopularWorlds mode={preferences.mode} projects={projects} onSelect={openWorld} />
      </>}

      {(view === 'ai' || visitedAI) && <div hidden={view !== 'ai'}><SectionBoundary name="AI studio"><Suspense fallback={<div className="section-loading content-section" role="status">Loading AI studio…</div>}><AIStudio initialPrompt={aiStarter} starterRequest={aiStarterRequest} active={view === 'ai'} /></Suspense></SectionBoundary></div>}
      {view === 'chromebooks' ? <SectionBoundary name="AI for Chromebooks"><Suspense fallback={<div className="section-loading content-section" role="status">Loading AI for Chromebooks…</div>}><ChromebookAI /></Suspense></SectionBoundary> : view === 'ai' ? null : view === 'story' ? <section className="story-page content-section"><div className="section-kicker"><span className="short-line" /> THE PERSON BEHIND THE PIXELS</div><div className="story-heading"><h1>A life in<br /><em>creation.</em></h1><div><p>Every universe starts somewhere.<br />This one starts with Turbo.</p><button className="secondary-button" onClick={() => setFilm(true)}><CirclePlay size={19} /> Play the cinematic story</button></div></div><div className="story-chapters">{story.map(chapter => <article key={chapter.number}><span className="chapter-number">{chapter.number}</span><div><span className="eyebrow">{chapter.label}</span><h2>{chapter.title}</h2><p>{chapter.text}</p></div><Sparkles size={24} /></article>)}</div><div className="story-ending"><Mark /><h2>The next chapter is<br /><span>already loading.</span></h2><button className="primary-button" onClick={explore}>Explore what’s been built <ArrowUpRight size={18} /></button></div></section> : <section className={`projects-section content-section ${view === 'collection' ? 'collection-page' : ''}`} id="projects">
        <div className="section-kicker"><span className="short-line" /> {view === 'collection' ? 'YOUR CREATIVE CONTROL ROOM' : 'THE EVER-EXPANDING COLLECTION'}</div><div className="section-heading"><div><h2>{view === 'collection' ? 'My collection' : 'Enter the universe'}<span className="heading-period">.</span></h2><p>{view === 'collection' ? (editable ? 'All your creations, together. Add something new or take a look around.' : 'Every creation, together. Take a look around the Turbo universe.') : 'Different worlds. Same creative DNA. Find your next rabbit hole.'}</p></div><div className="project-total"><span>{String(projects.length).padStart(2, '0')}</span> {projects.length === 1 ? 'WORLD' : 'WORLDS'} & COUNTING<ArrowUpRight size={17} /></div></div>
        {view === 'collection' && <div className="collection-stats"><div><Layers3 size={20} /><strong>{projects.length}</strong><span>Total projects</span></div><div><Globe2 size={20} /><strong>{websites}</strong><span>Websites</span></div><div><Smartphone size={20} /><strong>{apps}</strong><span>Apps</span></div><button className="secondary-button" onClick={exportProjects} disabled={!projects.length}><ArrowDownToLine size={17} /> Export project list</button></div>}
        <RecentWorlds projects={projects} recentIds={recentIds} onSelect={openWorld} onLaunch={recordRecent} onClear={clearRecentWorlds} />
        <div className="project-toolbar"><div className="filters" ref={filtersRef} role="group" aria-label="Filter projects"><button className={filter === 'all' ? 'active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}><LayoutGrid size={15} /> All worlds <span>{projects.length}</span></button><button className={filter === 'website' ? 'active' : ''} aria-pressed={filter === 'website'} onClick={() => setFilter('website')}><Globe2 size={15} /> Websites <span>{websites}</span></button><button className={filter === 'app' ? 'active' : ''} aria-pressed={filter === 'app'} onClick={() => setFilter('app')}><Smartphone size={15} /> Apps <span>{apps}</span></button><button className={`saved-filter ${filter === 'saved' ? 'active' : ''}`} aria-pressed={filter === 'saved'} onClick={() => setFilter('saved')}><Star size={15} /> Saved <span>{savedCount}</span></button></div><label className="search-field"><Search size={16} /><input ref={searchRef} type="search" maxLength={200} aria-label="Search projects" placeholder="Find your world…" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setSearch(''); }} />{search ? <button className="search-clear" aria-label="Clear search" onClick={() => { setSearch(''); searchRef.current?.focus(); }}><X size={15} /></button> : <kbd><Command size={10} /> K</kbd>}</label></div>
        <div className="discovery-controls"><p className="discovery-results" role="status" aria-label="Search results">{loading ? 'Finding your worlds…' : <><strong>{filtered.length}</strong> of {projects.length} worlds{search.trim() && <span> matching “{search.trim()}”</span>}</>}{hasFilters && <button onClick={resetDiscoveryAndFocus}>Reset filters <X size={12} /></button>}</p><div className="discovery-selects"><label>Category<select ref={categoryRef} aria-label="Category" value={category} onChange={event => setCategory(event.target.value)}><option value="all">Every category</option>{category !== 'all' && !categories.includes(category) && <option value={category}>{category}</option>}{categories.map(item => <option key={item} value={item}>{item}</option>)}</select></label><label>Sort by<select ref={sortRef} aria-label="Sort worlds" value={sort} onChange={event => setSort(event.target.value as DiscoverySort)}><option value="original">Original order</option><option value="featured">Featured first</option><option value="newest">Newest first</option><option value="az">Name, A–Z</option></select></label></div></div>
        {hasFilters && <div className="active-discovery-filters" role="group" aria-label="Active filters">
          {filter !== 'all' && <button onClick={() => { focusDiscoveryControl('all-worlds'); setFilter('all'); }} aria-label="Remove type filter"><span>{filter === 'website' ? 'Websites' : filter === 'app' ? 'Apps' : 'Saved worlds'}</span><X size={12} /></button>}
          {category !== 'all' && <button onClick={() => { focusDiscoveryControl('category'); setCategory('all'); }} aria-label="Remove category filter"><span>{category}</span><X size={12} /></button>}
          {!!search.trim() && <button onClick={() => { focusDiscoveryControl('search'); setSearch(''); }} aria-label="Remove search filter" title={search.trim()}><span>Search: {search.trim()}</span><X size={12} /></button>}
          {sort !== 'original' && <button onClick={() => { focusDiscoveryControl('sort'); setSort('original'); }} aria-label="Reset sort order"><span>{sort === 'az' ? 'Name, A–Z' : sort === 'newest' ? 'Newest first' : 'Featured first'}</span><X size={12} /></button>}
        </div>}
        {error && !projects.length ? <div className="empty-state"><WifiOff size={28} /><h3>We lost the signal.</h3><p role="alert">{error}</p><button className="secondary-button" onClick={retryCollection}>Try again</button></div> : loading && !projects.length ? <div className="project-grid" aria-busy="true" aria-label="Loading projects"><div className="skeleton-card" /><div className="skeleton-card" /><div className="skeleton-card" /></div> : <div className="project-grid" aria-busy={loading || undefined}>
          {filtered.map((project, index) => <article className="project-card" key={project.id}><button className="project-image-button" onClick={() => openWorld(project)} aria-label={`View ${project.title}`}><ProjectArt project={project} mode={preferences.mode} /><span className="card-index">{String(index + 1).padStart(2, '0')} / TURBO ORIGINAL</span>{project.featured && <span className="featured-badge"><Sparkles size={11} /> FEATURED</span>}<span className="card-open"><ArrowUpRight size={20} /></span></button><button className={`save-project-button ${savedIds.includes(project.id) ? 'saved' : ''}`} aria-label={`${savedIds.includes(project.id) ? 'Unsave' : 'Save'} ${project.title}`} aria-pressed={savedIds.includes(project.id)} onClick={() => toggleSaved(project)}><Star size={15} fill={savedIds.includes(project.id) ? 'currentColor' : 'none'} /></button><div className="project-card-body"><div className="project-tags"><span className="project-tag">{project.type === 'website' ? <Globe2 size={10} /> : <Smartphone size={10} />}{project.type}</span><span>{project.category}</span></div><button className="project-explore-link" onClick={() => openWorld(project)}><span>{project.status === 'setup-pending' ? 'View project details' : `Explore ${project.type === 'app' ? 'app' : 'website'}`}</span><ArrowUpRight size={17} /></button><p>{project.description || 'A new world in the Turbo universe. Open it and explore.'}</p><LinkCheckNote url={project.url} compact />{project.url && <a className="card-launch" href={project.url} target="_blank" rel="noopener noreferrer" onClick={() => recordRecent(project.id)} aria-label={`${project.status === 'setup-pending' ? 'View source for' : getLinkCheck(project.url)?.action ?? 'Launch'} ${project.title}`}>{project.status === 'setup-pending' ? 'View on GitHub' : getLinkCheck(project.url)?.action ?? 'Open world'}<ArrowUpRight size={14} /></a>}<div className="card-foot"><span className="status-dot" /> {project.status === 'setup-pending' ? 'SETUP PENDING' : 'IN THE UNIVERSE'}<span>TURBO ORIGINAL</span></div></div></article>)}
          {!projects.length && <div className="empty-state catalog-empty"><Compass size={29} /><h3>{editable ? 'Your universe is waiting.' : 'No worlds have been added yet.'}</h3><p>{editable ? 'Add your first website or app to give this collection a place to begin.' : 'New worlds will appear here as they are added. You can check again any time.'}</p><button className="secondary-button" onClick={editable ? () => setDialog(true) : retryCollection}>{editable ? 'Add your first world' : 'Check for worlds'}<ArrowRight size={16} /></button></div>}
          {!filtered.length && projects.length > 0 && <div className="empty-state filter-empty"><Compass size={29} /><h3>{filter === 'saved' && !search.trim() && category === 'all' ? 'Keep your favorite worlds close.' : filter === 'app' && !search.trim() && category === 'all' ? 'Your next app belongs here.' : 'No worlds found.'}</h3><p>{filter === 'saved' && !search.trim() && category === 'all' ? 'Tap the star on any project to save it on this device.' : filter === 'app' && !search.trim() && category === 'all' ? (editable ? 'Add an app link or upload a project to expand your universe.' : 'There are more worlds on the way. Explore the rest of the collection.') : 'Try another search or explore a different category.'}</p><button className="secondary-button" onClick={resetDiscoveryAndFocus}>Show all worlds <ArrowRight size={16} /></button></div>}
          {editable && <button className="add-world-card" onClick={() => setDialog(true)} disabled={offline}><span className="add-world-orbit"><Plus size={28} strokeWidth={1.2} /></span><span className="eyebrow">THERE’S ALWAYS ROOM FOR MORE</span><strong>Your next world<br />starts here.</strong><span className="add-world-link">Add a project <ArrowUpRight size={16} /></span><span className="add-world-hint">A website, an app, a new possibility.</span></button>}
        </div>}
        <div className="collection-note"><span><span className="status-dot" /> THE UNIVERSE IS ALWAYS EXPANDING</span>{editable ? <button className="text-button" onClick={() => setDialog(true)} disabled={offline}>Bring your projects together <ArrowRight size={15} /></button> : <span className="collection-readonly">Explore the collection. New worlds are added by Turbo.</span>}</div>
      </section>}

      {(view === 'universe' || view === 'story') && <section className="about-section content-section"><div className="about-art about-landscape" aria-hidden="true"><span className="landscape-frame" /><span className="about-art-label">ROOTED HERE. REACHING FURTHER.</span><span className="about-cross">+</span></div><div className="about-copy"><div className="section-kicker"><span className="short-line" /> MORE THAN A COLLECTION</div><h2>A little chaos.<br />A lot of <span>creation.</span></h2><p>Some people collect things. Turbo creates worlds. This is a living archive of the ideas, experiments, websites, and apps that make up one creative universe.</p><p>Different directions. One unmistakable energy.</p><button className="text-button about-story" onClick={() => navigate(view === 'story' ? 'universe' : 'story')}>{view === 'story' ? 'Back to the universe' : 'Get to know Turbo'} <ArrowUpRight size={18} /></button></div></section>}

      {view !== 'chromebooks' && <section className="app-banner content-section"><div className="app-banner-icon"><MonitorSmartphone size={29} /></div><div><span className="eyebrow">YOUR UNIVERSE. TO GO.</span><h2>Big ideas. Pocket-sized.</h2><p>Keep TurboUniverse one tap away. Install the app and take your worlds with you.</p></div><button className="secondary-button" onClick={() => setShowInstall(true)}>{installed ? <Check size={17} /> : <Download size={17} />}{installed ? 'App installed' : 'Get the app'}<ArrowUpRight size={16} /></button></section>}
    </main>

    <footer className="site-footer"><div className="footer-main"><a className="brand" href="#" onClick={e => { e.preventDefault(); navigate('universe'); }}><Mark /><span>TURBO<span className="brand-light">UNIVERSE</span></span></a><p>One creator. A universe of possibilities.</p><button className="text-button" onClick={() => window.scrollTo({ top: 0, behavior: scrollBehavior() })}>BACK TO TOP <ArrowUpRight size={15} /></button></div><div className="footer-bottom"><span>© {new Date().getFullYear()} TURBOUNIVERSE</span><span>IMAGINED & BUILT BY TURBO <Sparkles size={12} /></span><span><span className="status-dot" /> ALWAYS IN ORBIT</span></div></footer>

    {dialog && editable && <ProjectDialog maxUploadBytes={capabilities.maxUploadBytes} onClose={() => setDialog(false)} onCreated={() => { void loadProjects(); setToast('A new world has entered your universe.'); }} />}
    {login && capabilities.canManage && <OwnerLogin onClose={() => setLogin(false)} onSuccess={() => { setOwner(true); setLogin(false); setToast('Welcome back. Your universe is ready to manage.'); }} />}
    {film && <StoryFilm onClose={closeFilm} />}
    {selected && <ProjectDetails key={selected.id} returnFocus={detailReturnFocus} projects={projects} onSelect={openWorld} mode={preferences.mode} editable={editable} project={selected} onClose={closeDetails} onDelete={removeProject} saved={savedIds.includes(selected.id)} onToggleSaved={() => toggleSaved(selected)} />}
    {showInstall && <InstallDialog dialogRef={installRef} onClose={closeInstall} installed={installed} prompt={installPrompt} onInstall={async () => { if (!installPrompt) return; try { await installPrompt.prompt(); const choice = await installPrompt.userChoice; if (choice.outcome === 'accepted') setShowInstall(false); } finally { setInstallPrompt(current => current === installPrompt ? null : current); } }} />}
    {toast && <div className="toast" role="status"><Check size={17} />{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15} /></button></div>}
  </div>;
}

function InstallDialog({ dialogRef, onClose, installed, prompt, onInstall }: { dialogRef: React.RefObject<HTMLDivElement | null>; onClose: () => void; installed: boolean; prompt: InstallEvent | null; onInstall: () => Promise<void> }) {
  useDialogFocus(dialogRef, onClose);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestInstall = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    dialogRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    try { await onInstall(); }
    catch { setError('The browser couldn’t open installation. Use the browser menu instructions below to add TurboUniverse.'); }
    finally {
      setBusy(false);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
      });
    }
  };
  return <div className="dialog-backdrop" onClick={e => e.target === e.currentTarget && onClose()}><div className="install-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="install-title"><button className="icon-button" aria-label="Close install instructions" onClick={onClose}><X /></button><Mark /><span className="eyebrow">THE WHOLE UNIVERSE. ONE TAP.</span><h2 id="install-title">{installed ? 'You’re in orbit.' : 'Take Turbo with you.'}</h2><p>{installed ? 'TurboUniverse is already running as an app on this device.' : 'Install TurboUniverse on your home screen for a full-screen experience and offline access to your collection.'}</p>{error && <p className="form-error" role="alert">{error}</p>}{!installed && (prompt ? <button className="primary-button" disabled={busy} aria-busy={busy || undefined} onClick={() => void requestInstall()}>{busy ? 'Opening installation…' : 'Install TurboUniverse'} <Download size={18} /></button> : <div className="install-instructions"><strong>On iPhone or iPad</strong><p>Open in Safari, tap Share, then “Add to Home Screen.”</p><strong>On Android or desktop</strong><p>Open your browser menu and choose “Install app” or “Add to Home Screen” when available.</p><span className="field-hint">Installation requires HTTPS or localhost and a supported browser.</span></div>)}</div></div>;
}
