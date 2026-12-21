import type { Metadata } from "next";

import { AnalysesView } from "@/features/analyses/analyses-view";

export const metadata: Metadata = { title: "Analyses" };

export default function AnalysesPage() {
  return <AnalysesView />;
}
