"use client";

import { ArrowLeft, Database, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDatasets } from "@/features/datasets/api";
import { DatasetList } from "@/features/datasets/dataset-list";
import { UploadDropzone } from "@/features/datasets/upload-dropzone";
import { ApiError } from "@/services/api-client";

import { useProject } from "./api";
import { ProjectActions } from "./projects-view";

function BackLink() {
  return (
    <Link
      href="/projects"
      className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
    >
      <ArrowLeft aria-hidden className="size-4" />
      All projects
    </Link>
  );
}

function ProjectDatasets({ projectId }: { projectId: string }) {
  const datasets = useDatasets(projectId);

  if (datasets.isPending) return <LoadingState label="Loading datasets" rows={3} />;
  if (datasets.isError) {
    return (
      <ErrorState
        error={datasets.error}
        onRetry={() => datasets.refetch()}
        retrying={datasets.isFetching}
      />
    );
  }
  if (datasets.data.length === 0) {
    return (
      <EmptyState
        icon={Database}
        title="No datasets in this project"
        description="Upload a file above. DataMind reads it, checks its quality and describes every column."
      />
    );
  }
  return <DatasetList datasets={datasets.data} />;
}

export function ProjectView({ projectId }: { projectId: string }) {
  const router = useRouter();
  const project = useProject(projectId);

  if (project.isPending) {
    return (
      <div role="status" aria-label="Loading project" className="grid gap-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24" />
      </div>
    );
  }
  if (project.isError) {
    const missing = project.error instanceof ApiError && project.error.status === 404;
    return (
      <div className="grid gap-6">
        <BackLink />
        {missing ? (
          <EmptyState
            headingLevel={1}
            title="Project not found"
            description="It may have been deleted, or the link is wrong."
          />
        ) : (
          <ErrorState
            error={project.error}
            onRetry={() => project.refetch()}
            retrying={project.isFetching}
          />
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <BackLink />
        <PageHeader
          title={project.data.name}
          description={project.data.description ?? undefined}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild>
                <Link href={`/projects/${projectId}/workspace`}>
                  <MessagesSquare aria-hidden />
                  Open workspace
                </Link>
              </Button>
              <ProjectActions project={project.data} onDeleted={() => router.push("/projects")} />
            </div>
          }
        />
      </div>
      <section aria-labelledby="datasets-heading" className="grid gap-4">
        <h2 id="datasets-heading" className="text-md font-semibold text-fg">
          Datasets
        </h2>
        <UploadDropzone projectId={projectId} />
        <ProjectDatasets projectId={projectId} />
      </section>
    </div>
  );
}
