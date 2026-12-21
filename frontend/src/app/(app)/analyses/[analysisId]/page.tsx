import type { Metadata } from "next";

import { AnalysisView } from "@/features/analyses/analysis-view";

export const metadata: Metadata = { title: "Analysis" };

export default async function AnalysisPage({
  params,
}: {
  params: Promise<{ analysisId: string }>;
}) {
  const { analysisId } = await params;
  return <AnalysisView analysisId={analysisId} />;
}
