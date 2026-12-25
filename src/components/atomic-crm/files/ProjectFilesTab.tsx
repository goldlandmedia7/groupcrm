import type { Project } from "../types";
import { FileBrowser } from "./FileBrowser";
import { FilesUnavailable } from "./FilesUnavailable";
import { isFilesBackendAvailable } from "./filesApi";

/** The project's drawings, submissions, approvals and site photos. */
export function ProjectFilesTab({ project }: { project: Project }) {
  if (!isFilesBackendAvailable()) return <FilesUnavailable />;
  return (
    <FileBrowser
      scope={{
        tenantId: Number(project.tenant_id),
        projectId: Number(project.id),
      }}
      rootLabel="Project files"
    />
  );
}
