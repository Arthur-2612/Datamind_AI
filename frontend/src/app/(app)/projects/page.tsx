import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ProjectsView } from "@/features/projects/projects-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Projects");
}

export default function ProjectsPage() {
  return <ProjectsView />;
}
