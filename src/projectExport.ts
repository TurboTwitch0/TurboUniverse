import type { Project } from './projectCollection';

type ExportContext = { sourceOrigin: string; exportedAt: string };

function metadata({ title, type, url, description, category, year, featured, status }: Project) {
  return { title, type, url, description, category, year, featured, status };
}

/** Export importable links and upload references without copying any file contents. */
export function createProjectExport(projects: readonly Project[], { sourceOrigin, exportedAt }: ExportContext) {
  return {
    includesFiles: false as const,
    sourceOrigin,
    exportedAt,
    projects: projects.filter(project => project.url.trim()).map(metadata),
    uploadedProjectReferences: projects.filter(project => project.fileUrl || project.coverUrl).map(project => ({
      id: project.id,
      ...metadata(project),
      fileUrl: project.fileUrl,
      fileName: project.fileName,
      coverUrl: project.coverUrl,
    })),
  };
}
