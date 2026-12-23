import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { HistoryView } from "@/features/history/history-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("History");
}

export default function HistoryPage() {
  return <HistoryView />;
}
