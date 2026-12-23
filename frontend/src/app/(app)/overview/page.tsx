import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { OverviewView } from "@/features/overview/overview-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Overview");
}

export default function OverviewPage() {
  return <OverviewView />;
}
