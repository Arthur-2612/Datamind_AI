import type { Metadata } from "next";

import { WorkspaceView } from "@/features/conversations/workspace-view";

export const metadata: Metadata = { title: "Workspace" };

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  return <WorkspaceView projectId={projectId} />;
}
