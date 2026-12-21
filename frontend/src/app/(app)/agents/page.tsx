import type { Metadata } from "next";

import { AgentsView } from "@/features/agents/agents-view";

export const metadata: Metadata = { title: "AI agents" };

export default function AgentsPage() {
  return <AgentsView />;
}
