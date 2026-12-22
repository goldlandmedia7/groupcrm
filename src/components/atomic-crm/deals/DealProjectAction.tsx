import { useState } from "react";
import { CanAccess, useGetList } from "ra-core";
import { Link } from "react-router";
import { Building2, FolderKanban } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Deal, Project } from "../types";
import { ConvertLeadToProjectModal } from "./ConvertLeadToProjectModal";

/**
 * On a lead: the project it became, or the way to convert it once the client
 * has paid the advance.
 */
export const DealProjectAction = ({ deal }: { deal: Deal }) => {
  const [isConverting, setIsConverting] = useState(false);
  const { data: projects = [], isPending } = useGetList<Project>("projects", {
    filter: { deal_id: deal.id },
    pagination: { page: 1, perPage: 1 },
  });
  const project = projects[0];

  if (isPending) return null;

  if (project) {
    return (
      <Link
        to={`/projects/${project.id}/show`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        <FolderKanban className="h-4 w-4" />
        Project {project.reference_no}
      </Link>
    );
  }

  return (
    <CanAccess resource="projects" action="create">
      <Button size="sm" onClick={() => setIsConverting(true)}>
        <Building2 className="h-4 w-4" />
        Convert to project
      </Button>
      <ConvertLeadToProjectModal
        deal={isConverting ? deal : null}
        open={isConverting}
        onClose={() => setIsConverting(false)}
      />
    </CanAccess>
  );
};
