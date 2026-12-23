import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ReportsView } from "@/features/reports/reports-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Reports");
}

export default function ReportsPage() {
  return <ReportsView />;
}
