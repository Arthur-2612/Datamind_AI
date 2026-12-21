import type { Metadata } from "next";

import { ModelView } from "@/features/models/model-view";

export const metadata: Metadata = { title: "Model" };

export default async function ModelPage({ params }: { params: Promise<{ modelId: string }> }) {
  const { modelId } = await params;
  return <ModelView modelId={modelId} />;
}
