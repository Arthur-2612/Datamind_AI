"use client";

import { Folder, FolderKanban, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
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
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {projects.data.map((project) => (
          <li
            key={project.id}
            className="group spotlight flex min-h-40 lift flex-col gap-4 rounded-xl border border-border bg-surface p-5 hover:border-border-strong has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-focus/40"
          >
            <div className="flex items-start justify-between gap-3">
              <Folder
                aria-hidden
                strokeWidth={1.5}
                className="size-8 shrink-0 text-primary transition-transform duration-500 ease-[var(--ease-spring)] group-hover:scale-110 group-hover:-rotate-6"
              />
              {/* O menu fica acima do link que cobre o cartão, para continuar clicável. */}
              <div className="relative z-10">
                <ProjectActions project={project} />
              </div>
            </div>
            <div className="grid min-w-0 gap-1">
              <h2 className="truncate type-display text-md font-semibold text-fg">
                {/* O cartão inteiro abre o projeto: o link se estende pelo cartão. */}
                <Link
                  href={`/projects/${project.id}`}
                  className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
                >
                  {project.name}
                </Link>
              </h2>
              <p className="line-clamp-2 text-sm text-fg-muted">
                {project.description ?? t("No description")}
              </p>
            </div>
            <p className="mt-auto text-sm text-fg-faint">
              {t("Updated")} {fmt.formatRelativeTime(project.updated_at)}
            </p>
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
