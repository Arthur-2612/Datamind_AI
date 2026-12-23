import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { AgentsView } from "@/features/agents/agents-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("AI agents");
}

export default function AgentsPage() {
  return <AgentsView />;
}
