export type DiscoverySort = 'original' | 'az' | 'newest' | 'featured';
type Discoverable = { id: string; title: string; description: string; category: string; type: string; featured: boolean; createdAt: string };
type Options = { filter: string; category: string; search: string; sort: DiscoverySort; savedIds: string[] };

const normalize = (value: string) => value.normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();
const timestamp = (value: string) => Date.parse(value) || 0;

export function discoverProjects<T extends Discoverable>(projects: T[], options: Options): T[] {
  const query = normalize(options.search);
  const terms = query.split(' ').filter(Boolean);
  const compactQuery = terms.join('');
  const saved = new Set(options.savedIds);
  const ranks = new Map<T, number>();
  const result = projects.filter(project => {
    if (options.filter === 'saved' ? !saved.has(project.id) : options.filter !== 'all' && project.type !== options.filter) return false;
    if (options.category !== 'all' && project.category !== options.category) return false;
    if (!query) return true;

    const compactTitle = normalize(project.title).replace(/\s+/g, '');
    const inTitle = terms.every(term => compactTitle.includes(term));
    if (!inTitle) {
      const context = normalize(`${project.description} ${project.category}`);
      if (!terms.every(term => compactTitle.includes(term) || context.includes(term))) return false;
    }
    // Direct name matches come before mentions in other worlds' descriptions.
    if (options.sort === 'original') {
      ranks.set(project, compactTitle === compactQuery ? 0
        : compactTitle.startsWith(compactQuery) ? 1
        : inTitle ? 2 : 3);
    }
    return true;
  });
  if (ranks.size) result.sort((a, b) => ranks.get(a)! - ranks.get(b)!);
  if (options.sort === 'az') result.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
  if (options.sort === 'newest') result.sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt));
  if (options.sort === 'featured') result.sort((a, b) => Number(b.featured) - Number(a.featured));
  return result;
}
