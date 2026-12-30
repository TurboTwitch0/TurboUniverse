import { ArrowUpRight } from 'lucide-react';
import { findPopularWorld, POPULAR_WORLDS } from '../popularWorlds';
import type { Project } from '../projectCollection';
import type { ThemeMode } from '../theme';
import WorldImage from './WorldImage';

const earthScenes = ['earth-spring', 'earth-hero', 'earth-detail', 'earth-winter'];

type Props = {
  mode: ThemeMode;
  projects: Project[];
  onSelect: (project: Project) => void;
  onLaunch: (id: string) => void;
};

export default function PopularWorlds({ projects, onSelect, mode, onLaunch }: Props) {
  const worlds = POPULAR_WORLDS.flatMap((world, index) => {
    const project = findPopularWorld(projects, world.id);
    return project ? [{ world, project, index }] : [];
  });
  if (!worlds.length) return null;

  return <section className="popular-worlds content-section" aria-labelledby="popular-worlds-title">
    <div className="section-kicker"><span className="short-line" /> POPULAR DESTINATIONS</div>
    <div className="popular-worlds-heading">
      <h2 id="popular-worlds-title">Four worlds.<br className="popular-mobile-break" /> Endless possibilities<span>.</span></h2>
      <p>Start with a favorite. See where it takes you.</p>
    </div>
    <div className="popular-worlds-grid">
      {worlds.map(({ world, project, index }) => {
        const pending = project.status === 'setup-pending';
        const launch = `${pending ? 'View project' : 'Open'} ${world.displayTitle}`;
        return <article className="popular-world" key={world.id}>
          <button className="popular-world-image" onClick={() => onSelect(project)} aria-label={`Discover ${world.displayTitle}`}>
            <WorldImage src={project.coverUrl || (mode === 'earth' ? `/images/${earthScenes[index]}.webp` : world.image)}
              fallbackSrc={mode === 'earth' ? '/images/earth-spring.webp' : '/images/cinematic-horizon.webp'}
              alt="" loading="lazy" decoding="async" width="1200" height="800" />
            <span className="popular-world-shade" aria-hidden="true" />
            <span className="popular-world-number">0{index + 1} / {world.label}</span>
            <span className="popular-world-name"><strong>{world.displayTitle}</strong><span>{world.tagline}</span></span>
            <span className="popular-world-open" aria-hidden="true"><ArrowUpRight size={18} /></span>
          </button>
          <div className="popular-world-copy">
            <span>{pending ? 'SETUP PENDING' : project.type === 'app' ? 'APP' : 'WEBSITE'} / {world.label}</span>
            <p>{world.description}</p>
            <div className="popular-world-actions">
              {project.url && <a className="popular-world-launch" href={project.url} target="_blank" rel="noopener noreferrer"
                onClick={() => onLaunch(project.id)} aria-label={launch} title={launch + ' in a new tab'}>
                {pending ? 'View on GitHub' : project.type === 'app' ? 'Open app' : 'Open website'} <ArrowUpRight size={14} />
              </a>}
              <button className="popular-world-details" onClick={() => onSelect(project)} aria-label={'Details about ' + world.displayTitle}>Details</button>
            </div>
          </div>
        </article>;
      })}
    </div>
  </section>;
}
