import type { ReactNode } from 'react';
import { getWorldPresentation } from '../popularWorlds';
import type { Project } from '../projectCollection';
import type { ThemeMode } from '../theme';
import WorldImage from './WorldImage';

const spaceScenes = ['cinematic-horizon', 'cinematic-nebula', 'space-03', 'space-04', 'space-05', 'space-06'];
const earthScenes = ['earth-spring', 'earth-hero', 'earth-detail', 'earth-winter'];

export function ProjectCover({ project, mode }: { project: Project; mode: ThemeMode }) {
  const scene = [...project.id].reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0, 0) % spaceScenes.length;
  const image = project.coverUrl || (mode === 'space' ? getWorldPresentation(project)?.image : undefined)
    || `/images/${mode === 'earth' ? earthScenes[scene % earthScenes.length] : spaceScenes[scene]}.webp`;
  return <WorldImage src={image} fallbackSrc={mode === 'earth' ? '/images/earth-spring.webp' : '/images/cinematic-horizon.webp'}
    alt="" loading="lazy" decoding="async" width="1600" height="900" />;
}

export default function ProjectArt({ project, mode, children }: { project: Project; mode: ThemeMode; children?: ReactNode }) {
  return <div className="project-art cinematic-project-art">
    <ProjectCover project={project} mode={mode} />
    <span className="project-art-shade" aria-hidden="true" />
    {children}
  </div>;
}
