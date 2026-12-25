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

import {
  useCreateProject,
  useDeleteProject,
  useProjects,
  useUpdateProject,
  type Project,
} from "./api";
import { ProjectFormDialog } from "./project-form-dialog";
import { useI18n } from "@/i18n";

/** Menu de ações de um projeto (editar e apagar), usado na lista e na página do projeto. */
export function ProjectActions({
  project,
  onDeleted,
}: {
  project: Project;
  onDeleted?: () => void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const update = useUpdateProject(project.id);
  const remove = useDeleteProject();

  async function confirmDelete() {
    try {
      await remove.mutateAsync(project.id);
      toast.success(t("Project deleted"));
      onDeleted?.();
    } catch (error) {
      toast.error(t("The project could not be deleted"), { description: describeError(error, t) });
      throw error;
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("Actions for {name}", { name: project.name })}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil aria-hidden />
            {t("Edit project")}
          </DropdownMenuItem>
          <DropdownMenuItem destructive onSelect={() => setDeleting(true)}>
            <Trash2 aria-hidden />
            {t("Delete project")}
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
        title={t("Delete {name}?", { name: project.name })}
        description={t("The project and its datasets will no longer be available.")}
        confirmLabel={t("Delete project")}
        destructive
        onConfirm={confirmDelete}
      />
    </>
  );
}

export function ProjectsView() {
  const { t, fmt } = useI18n();
  const projects = useProjects();
  const create = useCreateProject();
  const [creating, setCreating] = useState(false);

  const newProjectButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus aria-hidden />
      {t("New project")}
    </Button>
  );

  let content: React.ReactNode;
  if (projects.isPending) {
    content = <LoadingState label={t("Loading projects")} rows={4} />;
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
        title={t("No projects yet")}
        description={t(
          "Create a project, then upload a CSV, Excel, Parquet or JSON file to explore it.",
        )}
        action={newProjectButton}
      />
    );
  } else {
    content = (
      <ul className="grid gap-3">
        {projects.data.map((project) => (
          <li
            key={project.id}
            className="group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-2 rounded-d bg-surface py-6 pr-6 pl-6 transition-colors duration-200 [--d:44px] hover:bg-primary hover:text-primary-fg has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-focus/60 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_auto_auto] md:pr-8 md:pl-8"
          >
            <h2 className="type-display text-xl break-words">
              {/* A linha inteira abre o projeto: o link se estende por ela. */}
              <Link
                href={`/projects/${project.id}`}
                className="after:absolute after:inset-0 after:rounded-d focus-visible:outline-none"
              >
                {project.name}
              </Link>
            </h2>
            <p className="line-clamp-2 text-fg-muted transition-colors duration-200 group-hover:text-primary-fg max-md:col-span-2 max-md:row-start-2">
              {project.description ?? t("No description")}
            </p>
            <p className="text-sm text-fg-muted transition-colors duration-200 group-hover:text-primary-fg max-md:col-span-2 max-md:row-start-3">
              {t("Updated")} {fmt.formatRelativeTime(project.updated_at)}
            </p>
            {/* O menu fica acima do link que cobre a linha, para continuar clicável. */}
            <div className="relative z-10 max-md:col-start-2 max-md:row-start-1">
              <ProjectActions project={project} />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="grid gap-8">
      <PageHeader
        title={t("Projects")}
        description={t("Each project keeps its own datasets.")}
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
