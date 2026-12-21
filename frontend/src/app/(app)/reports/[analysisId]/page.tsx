import type { Metadata } from "next";

import { ReportViewer } from "@/features/reports/report-viewer";

export const metadata: Metadata = { title: "Report" };

export default async function ReportPage({
  params,
}: {
  params: Promise<{ analysisId: string }>;
}) {
  const { analysisId } = await params;
  return <ReportViewer analysisId={analysisId} />;
}
