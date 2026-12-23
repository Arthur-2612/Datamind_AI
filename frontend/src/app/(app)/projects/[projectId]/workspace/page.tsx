import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { WorkspaceView } from "@/features/conversations/workspace-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Workspace");
}

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  return <WorkspaceView projectId={projectId} />;
}
