import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ModelView } from "@/features/models/model-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Model");
}

export default async function ModelPage({ params }: { params: Promise<{ modelId: string }> }) {
  const { modelId } = await params;
  return <ModelView modelId={modelId} />;
}
