import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ReportViewer } from "@/features/reports/report-viewer";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Report");
}

export default async function ReportPage({ params }: { params: Promise<{ analysisId: string }> }) {
  const { analysisId } = await params;
  return <ReportViewer analysisId={analysisId} />;
}
