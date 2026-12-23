import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { AnalysisView } from "@/features/analyses/analysis-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Analysis");
}

export default async function AnalysisPage({
  params,
}: {
  params: Promise<{ analysisId: string }>;
}) {
  const { analysisId } = await params;
  return <AnalysisView analysisId={analysisId} />;
}
