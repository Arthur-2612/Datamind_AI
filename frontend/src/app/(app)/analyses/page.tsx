import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { AnalysesView } from "@/features/analyses/analyses-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Analyses");
}

export default function AnalysesPage() {
  return <AnalysesView />;
}
