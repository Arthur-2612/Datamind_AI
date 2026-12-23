import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { DatasetView } from "@/features/datasets/dataset-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Dataset");
}

export default async function DatasetPage({ params }: { params: Promise<{ datasetId: string }> }) {
  const { datasetId } = await params;
  return <DatasetView datasetId={datasetId} />;
}
