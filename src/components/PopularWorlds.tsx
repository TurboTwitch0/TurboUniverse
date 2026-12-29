import { ArrowRight, ArrowUpRight, Gamepad2, GraduationCap, MessageCircle, TrendingUp } from 'lucide-react';
import { findPopularWorld, POPULAR_WORLDS } from '../popularWorlds';
import type { Project } from '../projectCollection';
import type { ThemeMode } from '../theme';
import WorldImage from './WorldImage';

const icons = { CONNECTION: MessageCircle, PLAY: Gamepad2, PERSPECTIVE: TrendingUp, DISCOVERY: GraduationCap };
const earthScenes = ['earth-spring', 'earth-hero', 'earth-detail', 'earth-winter'];

type Props = {
  mode: ThemeMode;
  projects: Project[];
  onSelect: (project: Project) => void;
  onLaunch: (id: string) => void;
  onBrowse: () => void;
};

export default function PopularWorlds({ projects, onSelect, mode, onLaunch, onBrowse }: Props) {
  const worlds = POPULAR_WORLDS.flatMap((world, index) => {
    const project = findPopularWorld(projects, world.id);
    return project ? [{ world, project, index }] : [];
  });
  if (!worlds.length) return null;

  return <section className="popular-worlds content-section" aria-labelledby="popular-worlds-title">
    <div className="popular-worlds-heading">
      <h2 id="popular-worlds-title">Popular worlds</h2>
      <button onClick={onBrowse}>View all <ArrowRight size={17} /></button>
    </div>
    <div className="popular-worlds-grid">
      {worlds.map(({ world, project, index }) => {
        const Icon = icons[world.label];
        const pending = project.status === 'setup-pending';
        const launch = `${pending ? 'View project' : 'Open'} ${world.displayTitle}`;
        return <article className="popular-world" key={world.id}>
          <button className="popular-world-image" onClick={() => onSelect(project)} aria-label={`Discover ${world.displayTitle}`}>
            <WorldImage src={project.coverUrl || (mode === 'earth' ? `/images/${earthScenes[index]}.webp` : world.image)}
              fallbackSrc={mode === 'earth' ? '/images/earth-spring.webp' : '/images/cinematic-horizon.webp'}
              alt="" loading="lazy" decoding="async" width="1200" height="800" />
            <span className="popular-icon"><Icon size={22} aria-hidden="true" /></span>
            <span className="popular-world-name"><strong>{world.displayTitle}</strong>
              <span>{pending ? 'Setup pending' : world.tagline}</span>
            </span>
          </button>
          {project.url && <a className="popular-world-launch" href={project.url} target="_blank" rel="noopener noreferrer"
            onClick={() => onLaunch(project.id)} aria-label={launch} title={`${launch} in a new tab`}>
            {pending ? 'Source' : 'Open'}<ArrowUpRight size={16} />
          </a>}
        </article>;
      })}
    </div>
  </section>;
}
