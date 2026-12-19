import type { Metadata } from "next";

import { ProjectView } from "@/features/projects/project-view";

export const metadata: Metadata = { title: "Project" };

// O id vem da URL (/projects/<id>). Os dados são buscados no navegador, com a
// sessão do usuário, então a página em si não precisa consultar a API.
export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectView projectId={projectId} />;
}
