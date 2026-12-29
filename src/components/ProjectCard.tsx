import { ArrowUpRight, ChevronRight, Globe2, Smartphone, Sparkles, Star } from 'lucide-react';
import { getLinkCheck } from '../linkChecks';
import type { Project } from '../projectCollection';
import type { ThemeMode } from '../theme';
import LinkCheckNote from './LinkCheckNote';
import ProjectArt from './ProjectArt';

type Props = {
  project: Project;
  mode: ThemeMode;
  saved: boolean;
  onSelect: (project: Project) => void;
  onSave: (project: Project) => void;
  onLaunch: (id: string) => void;
};

export default function ProjectCard({ project, mode, saved, onSelect, onSave, onLaunch }: Props) {
  const pending = project.status === 'setup-pending';
  const action = getLinkCheck(project.url)?.action;
  const TypeIcon = project.type === 'website' ? Globe2 : Smartphone;
  return <article className="project-card">
    <ProjectArt project={project} mode={mode}>
      <div className="project-art-title">
        <h3 aria-label={project.title}>
          <button className="project-image-button" onClick={() => onSelect(project)} aria-label={`View ${project.title}`}>{project.title}</button>
        </h3>
      </div>
      {project.featured && <span className="featured-badge"><Sparkles size={13} />Featured</span>}
    </ProjectArt>
    <button className={`save-project-button ${saved ? 'saved' : ''}`} aria-label={`${saved ? 'Unsave' : 'Save'} ${project.title}`}
      aria-pressed={saved} onClick={() => onSave(project)}><Star size={18} fill={saved ? 'currentColor' : 'none'} /></button>
    <div className="project-card-body">
      <div className="project-tags">
        <span className="project-tag"><TypeIcon size={14} />{project.type}</span>
        <span>{project.category}</span>
      </div>
      {project.description && <p>{project.description}</p>}
      <LinkCheckNote url={project.url} compact />
    </div>
    <div className="project-card-actions">
      {pending && <span className="pending-label">SETUP PENDING</span>}
      {project.url && <a className="card-launch" href={project.url} target="_blank" rel="noopener noreferrer"
        onClick={() => onLaunch(project.id)} aria-label={`${pending ? 'View source for' : action ?? 'Launch'} ${project.title}`}>
        {pending ? 'View on GitHub' : action ?? 'Open world'}<ArrowUpRight size={16} />
      </a>}
      <button className="project-explore-link" onClick={() => onSelect(project)} aria-label={`Project details for ${project.title}`}>
        Details<ChevronRight size={16} />
      </button>
    </div>
  </article>;
}
