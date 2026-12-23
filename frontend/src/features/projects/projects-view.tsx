"use client";

import { FolderKanban, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { EmptyState } from "@/components/states/empty-state";
import { describeError, ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toaster";
import { formatRelativeTime } from "@/lib/format";

import {
  useCreateProject,
  useDeleteProject,
  useProjects,
  useUpdateProject,
  type Project,
} from "./api";
import { ProjectFormDialog } from "./project-form-dialog";

/** Menu de ações de um projeto (editar e apagar), usado na lista e na página do projeto. */
export function ProjectActions({
  project,
  onDeleted,
}: {
  project: Project;
  onDeleted?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const update = useUpdateProject(project.id);
  const remove = useDeleteProject();

  async function confirmDelete() {
    try {
      await remove.mutateAsync(project.id);
      toast.success("Project deleted");
      onDeleted?.();
    } catch (error) {
      toast.error("The project could not be deleted", { description: describeError(error) });
      throw error;
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${project.name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil aria-hidden />
            Edit project
          </DropdownMenuItem>
          <DropdownMenuItem destructive onSelect={() => setDeleting(true)}>
            <Trash2 aria-hidden />
            Delete project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ProjectFormDialog
        open={editing}
        onOpenChange={setEditing}
        project={project}
        onSubmit={(values) => update.mutateAsync(values)}
      />
      <ConfirmationDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${project.name}?`}
        description="The project and its datasets will no longer be available."
        confirmLabel="Delete project"
        destructive
        onConfirm={confirmDelete}
      />
    </>
  );
}

export function ProjectsView() {
  const projects = useProjects();
  const create = useCreateProject();
  const [creating, setCreating] = useState(false);

  const newProjectButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus aria-hidden />
      New project
    </Button>
  );

  let content: React.ReactNode;
  if (projects.isPending) {
    content = <LoadingState label="Loading projects" rows={4} />;
  } else if (projects.isError) {
    content = (
      <ErrorState
        error={projects.error}
        onRetry={() => projects.refetch()}
        retrying={projects.isFetching}
      />
    );
  } else if (projects.data.length === 0) {
    content = (
      <EmptyState
        icon={FolderKanban}
        title="No projects yet"
        description="Create a project, then upload a CSV, Excel, Parquet or JSON file to explore it."
        action={newProjectButton}
      />
    );
  } else {
    content = (
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {projects.data.map((project) => (
          <li key={project.id} className="flex items-center gap-4 px-4 py-3">
            <div className="grid min-w-0 flex-1 gap-0.5">
              <Link
                href={`/projects/${project.id}`}
                className="truncate font-medium text-fg hover:text-primary hover:underline"
              >
                {project.name}
              </Link>
              <p className="truncate text-sm text-fg-muted">
                {project.description ?? "No description"}
              </p>
            </div>
            <span className="hidden shrink-0 text-sm text-fg-muted sm:block">
              Updated {formatRelativeTime(project.updated_at)}
            </span>
            <ProjectActions project={project} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Projects"
        description="Each project keeps its own datasets."
        actions={projects.data?.length ? newProjectButton : undefined}
      />
      {content}
      <ProjectFormDialog
        open={creating}
        onOpenChange={setCreating}
        onSubmit={(values) => create.mutateAsync(values)}
      />
    </div>
  );
}
