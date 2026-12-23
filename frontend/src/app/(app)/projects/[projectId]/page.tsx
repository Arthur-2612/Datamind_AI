import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ProjectView } from "@/features/projects/project-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Project");
}

// O id vem da URL (/projects/<id>). Os dados são buscados no navegador, com a
// sessão do usuário, então a página em si não precisa consultar a API.
export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectView projectId={projectId} />;
}
