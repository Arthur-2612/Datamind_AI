import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { DatasetsView } from "@/features/datasets/datasets-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Datasets");
}

export default function DatasetsPage() {
  return <DatasetsView />;
}
