import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ModelsView } from "@/features/models/models-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Models");
}

export default function ModelsPage() {
  return <ModelsView />;
}
