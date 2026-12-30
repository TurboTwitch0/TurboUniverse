import { useImperativeHandle, useRef, type Ref } from 'react';
import { Globe2, Layers3, LayoutGrid, List, Search, Smartphone, Star, X } from 'lucide-react';
import type { DiscoverySort } from '../discovery';
import type { Project } from '../projectCollection';
import type { CollectionLayout } from '../useCollectionLayout';
import type { useDiscoveryState } from '../useDiscoveryState';

export type DiscoveryControl = 'search' | 'category' | 'sort' | 'active-filter' | 'all-worlds';
export type ToolbarHandle = { focusControl: (control: DiscoveryControl, enteringCollection?: boolean) => boolean };

type Props = {
  ref: Ref<ToolbarHandle>;
  projects: Project[];
  savedCount: number;
  resultCount: number;
  loading: boolean;
  discovery: ReturnType<typeof useDiscoveryState>;
  layout: CollectionLayout;
  onLayout: (layout: CollectionLayout) => void;
  onReset: () => void;
};

const sortLabels = { az: 'Name, A–Z', newest: 'Newest first', featured: 'Featured first' };

export default function CollectionToolbar({ ref, projects, savedCount, resultCount, loading, discovery, layout, onLayout, onReset }: Props) {
  const { filter, setFilter, search, setSearch, category, setCategory, sort, setSort } = discovery;
  const searchRef = useRef<HTMLInputElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const sortRef = useRef<HTMLSelectElement>(null);

  function focusControl(control: DiscoveryControl, enteringCollection = false) {
    const target = control === 'search' ? searchRef.current
      : control === 'category' ? categoryRef.current
      : control === 'sort' ? sortRef.current
      : control === 'all-worlds' ? filtersRef.current?.querySelector<HTMLButtonElement>('button')
      : filtersRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!target) return false;
    target.focus({ preventScroll: true });
    // Search opens directly on the results, even with stats and recent worlds above them.
    if (enteringCollection) {
      const destination = control === 'search' ? target.closest('.collection-toolbar')
        : target.closest('.projects-section')?.querySelector('.section-heading');
      destination?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    return true;
  }
  useImperativeHandle(ref, () => ({ focusControl }));

  const categories = [...new Set(projects.map(project => project.category))].sort((a, b) => a.localeCompare(b));
  const apps = projects.filter(project => project.type === 'app').length;
  const filters = [
    { id: 'all', label: 'All worlds', count: projects.length, Icon: Layers3 },
    { id: 'website', label: 'Websites', count: projects.length - apps, Icon: Globe2 },
    { id: 'app', label: 'Apps', count: apps, Icon: Smartphone },
    { id: 'saved', label: 'Saved', count: savedCount, Icon: Star },
  ];
  const hasFilters = !!search.trim() || category !== 'all' || filter !== 'all' || sort !== 'original';
  const commandKey = /Mac|iPad|iPhone/.test(navigator.platform) ? '⌘' : 'Ctrl';

  return <div className="collection-toolbar">
    <div className="project-toolbar">
      <div className="search-field">
        <Search size={19} aria-hidden="true" />
        <input ref={searchRef} type="search" maxLength={200} aria-label="Search projects" placeholder="Search projects…"
          aria-keyshortcuts="Control+k Meta+k" value={search} onChange={event => setSearch(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) setSearch(''); }} />
        {search ? <button className="search-clear" aria-label="Clear search" onClick={() => { setSearch(''); searchRef.current?.focus(); }}>
          <X size={17} />
        </button> : <kbd aria-hidden="true">{commandKey} K</kbd>}
      </div>
      <div className="discovery-selects">
        <label><span>Category</span><select ref={categoryRef} aria-label="Category" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="all">Every category</option>
          {category !== 'all' && !categories.includes(category) && <option value={category}>{category}</option>}
          {categories.map(item => <option key={item} value={item}>{item}</option>)}
        </select></label>
        <label><span>Sort by</span><select ref={sortRef} aria-label="Sort worlds" value={sort} onChange={event => setSort(event.target.value as DiscoverySort)}>
          <option value="original">{search.trim() ? 'Best match' : 'Original order'}</option>
          <option value="featured">{sortLabels.featured}</option>
          <option value="newest">{sortLabels.newest}</option>
          <option value="az">{sortLabels.az}</option>
        </select></label>
      </div>
      <div className="layout-switch" role="group" aria-label="Collection layout">
        <button aria-label="Grid view" title="Grid view" aria-pressed={layout === 'grid'} onClick={() => onLayout('grid')}><LayoutGrid size={18} /></button>
        <button aria-label="List view" title="List view" aria-pressed={layout === 'list'} onClick={() => onLayout('list')}><List size={20} /></button>
      </div>
    </div>
    <div className="discovery-controls">
      <div className="filters" ref={filtersRef} role="group" aria-label="Filter projects">
        {filters.map(({ id, label, count, Icon }) => <button key={id} className={filter === id ? 'active' : ''}
          aria-pressed={filter === id} aria-label={`${label} ${count}`} onClick={() => setFilter(id)}>
          <Icon size={16} aria-hidden="true" />
          {id === 'all' ? <span>All<span className="filter-name-long"> worlds</span></span> : label}
          <span className="filter-count">{count}</span>
        </button>)}
      </div>
      <p className={hasFilters || loading ? 'discovery-results' : 'discovery-results is-total'} role="status" aria-label="Search results" aria-atomic="true">
        {loading ? 'Finding your worlds…' : hasFilters ? <><strong>{resultCount}</strong> of {projects.length} worlds</>
          : `${projects.length} ${projects.length === 1 ? 'world' : 'worlds'}`}
        {hasFilters && <button onClick={onReset}>Reset filters <X size={14} /></button>}
      </p>
    </div>
    {hasFilters && <div className="active-discovery-filters" role="group" aria-label="Active filters">
      {filter !== 'all' && <button onClick={() => { focusControl('all-worlds'); setFilter('all'); }} aria-label="Remove type filter">
        <span>{filter === 'website' ? 'Websites' : filter === 'app' ? 'Apps' : 'Saved worlds'}</span><X size={12} />
      </button>}
      {category !== 'all' && <button onClick={() => { focusControl('category'); setCategory('all'); }} aria-label="Remove category filter">
        <span>{category}</span><X size={12} />
      </button>}
      {!!search.trim() && <button onClick={() => { focusControl('search'); setSearch(''); }} aria-label="Remove search filter" title={search.trim()}>
        <span>Search: {search.trim()}</span><X size={12} />
      </button>}
      {sort !== 'original' && <button onClick={() => { focusControl('sort'); setSort('original'); }} aria-label="Reset sort order">
        <span>{sortLabels[sort]}</span><X size={12} />
      </button>}
    </div>}
  </div>;
}
