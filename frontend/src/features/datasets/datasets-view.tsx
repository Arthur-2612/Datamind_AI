"use client";

import { Database } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";

import { useDatasets } from "./api";
import { DatasetList } from "./dataset-list";

export function DatasetsView() {
  const datasets = useDatasets();

  let content: React.ReactNode;
  if (datasets.isPending) {
    content = <LoadingState label="Loading datasets" rows={5} />;
  } else if (datasets.isError) {
    content = (
      <ErrorState
        error={datasets.error}
        onRetry={() => datasets.refetch()}
        retrying={datasets.isFetching}
      />
    );
  } else if (datasets.data.length === 0) {
    content = (
      <EmptyState
        icon={Database}
        title="No datasets yet"
        description="Datasets are uploaded inside a project. Open a project to add the first file."
        action={
          <Button asChild>
            <Link href="/projects">Go to projects</Link>
          </Button>
        }
      />
    );
  } else {
    content = <DatasetList datasets={datasets.data} showProject />;
  }

  return (
    <div className="grid gap-8">
      <PageHeader title="Datasets" description="Every file uploaded across your projects." />
      {content}
    </div>
  );
}
