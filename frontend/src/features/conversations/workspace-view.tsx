"use client";

/**
 * Workspace do projeto (ADR-0017): conversar com os dados.
 *
 * Três áreas: o chat (conversas e mensagens), o contexto (o dataset escolhido)
 * e a execução (as etapas da análise escolhida no chat). Em telas largas as
 * três aparecem juntas; abaixo do breakpoint "lg" viram abas.
 *
 * O que fica escolhido (conversa, dataset, análise) é estado desta tela.
 * Quando a pessoa ainda não escolheu nada, usamos um padrão razoável: a
 * conversa mais recente, o dataset da última mensagem e a última análise.
 */
import { ArrowLeft, Database, MessageSquarePlus, MessagesSquare, Workflow } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { SectionHeading } from "@/components/layout/section-heading";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDatasets, type Dataset } from "@/features/datasets/api";
import { useProject } from "@/features/projects/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { ApiError } from "@/services/api-client";

import { AnalysisReply } from "./analysis-reply";
import {
  useConversation,
  useConversations,
  useCreateConversation,
  useSendMessage,
  type Conversation,
  type ConversationDetail,
  type MessageInput,
} from "./api";
import { Composer } from "./composer";
import { ContextPane } from "./context-pane";
import { ExecutionPane } from "./execution-pane";
import { useI18n } from "@/i18n";

type Area = "chat" | "dataset" | "execution";

function Thread({
  conversation,
  selectedAnalysis,
  onShowSteps,
}: {
  conversation: ConversationDetail;
  selectedAnalysis: string | null;
  onShowSteps: (analysisId: string) => void;
}) {
  const { t, fmt } = useI18n();
  const list = useRef<HTMLOListElement>(null);
  const count = conversation.messages.length;

  // Uma mensagem nova aparece no fim: rolamos até ela.
  useEffect(() => {
    list.current?.lastElementChild?.scrollIntoView?.({ block: "nearest" });
  }, [count]);

  if (count === 0) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title={t("Ask about a dataset")}
        description={t(
          "Each message runs an analysis. Its results come back here, computed by Python and checked before they are shown.",
        )}
      />
    );
  }
  return (
    <ol ref={list} aria-label={t("Messages")} className="grid gap-6">
      {conversation.messages.map((message) => (
        <li key={message.id} className="grid gap-3">
          <div className="grid justify-items-end gap-1">
            <p className="max-w-[60ch] rounded-lg bg-primary-subtle px-4 py-2.5 whitespace-pre-line text-fg">
              {message.content}
            </p>
            <span className="text-sm text-fg-muted">
              {fmt.formatRelativeTime(message.created_at)}
            </span>
          </div>
          {message.analysis_id ? (
            <AnalysisReply
              analysisId={message.analysis_id}
              selected={message.analysis_id === selectedAnalysis}
              onShowSteps={() => onShowSteps(message.analysis_id as string)}
            />
          ) : (
            <p className="text-sm text-fg-muted">
              {t("The analysis for this message was deleted.")}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function ConversationPicker({
  conversations,
  value,
  onChange,
  onCreate,
  creating,
}: {
  conversations: Conversation[];
  value: string | null;
  onChange: (id: string) => void;
  onCreate: () => void;
  creating: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-end gap-3">
      {conversations.length > 0 ? (
        <div className="grid min-w-0 flex-1 basis-64 gap-1.5">
          <label htmlFor="conversation" className="text-sm font-medium text-fg">
            {t("Conversation")}
          </label>
          <Select
            id="conversation"
            value={value ?? ""}
            onChange={(event) => onChange(event.target.value)}
          >
            {conversations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      <Button variant="secondary" onClick={onCreate} disabled={creating}>
        {creating ? <Spinner /> : <MessageSquarePlus aria-hidden />}
        {t("New conversation")}
      </Button>
    </div>
  );
}

function Chat({
  projectId,
  datasets,
  datasetId,
  onDatasetChange,
  selectedAnalysis,
  onShowSteps,
  conversationId,
  onConversationChange,
}: {
  projectId: string;
  datasets: Dataset[];
  datasetId: string;
  onDatasetChange: (id: string) => void;
  selectedAnalysis: string | null;
  onShowSteps: (analysisId: string) => void;
  conversationId: string | null;
  onConversationChange: (id: string) => void;
}) {
  const { t } = useI18n();
  const conversations = useConversations(projectId);
  const create = useCreateConversation(projectId);
  const send = useSendMessage(projectId);

  async function onCreate() {
    try {
      const created = await create.mutateAsync();
      onConversationChange(created.id);
    } catch {
      // O erro aparece abaixo do seletor.
    }
  }

  async function onSend(body: MessageInput): Promise<boolean> {
    try {
      // Sem conversa ainda, a primeira mensagem cria uma.
      const id = conversationId ?? (await create.mutateAsync()).id;
      onConversationChange(id);
      const message = await send.mutateAsync({ conversationId: id, body });
      if (message.analysis_id) onShowSteps(message.analysis_id);
      return true;
    } catch {
      return false;
    }
  }

  if (conversations.isPending) return <LoadingState label={t("Loading conversations")} rows={3} />;
  if (conversations.isError) {
    return (
      <ErrorState
        error={conversations.error}
        onRetry={() => conversations.refetch()}
        retrying={conversations.isFetching}
      />
    );
  }

  return (
    <div className="grid gap-6">
      <ConversationPicker
        conversations={conversations.data}
        value={conversationId}
        onChange={onConversationChange}
        onCreate={onCreate}
        creating={create.isPending}
      />
      {create.isError && !send.isPending ? (
        <p role="alert" className="text-sm text-danger">
          {t("The conversation could not be created. Try again.")}
        </p>
      ) : null}

      <ConversationBody
        conversationId={conversationId}
        selectedAnalysis={selectedAnalysis}
        onShowSteps={onShowSteps}
      />

      <Composer
        datasets={datasets}
        datasetId={datasetId}
        onDatasetChange={onDatasetChange}
        onSend={onSend}
        sending={send.isPending || create.isPending}
        error={send.error}
      />
    </div>
  );
}

/** As mensagens da conversa escolhida, ou um convite quando ainda não há conversa. */
function ConversationBody({
  conversationId,
  selectedAnalysis,
  onShowSteps,
}: {
  conversationId: string | null;
  selectedAnalysis: string | null;
  onShowSteps: (analysisId: string) => void;
}) {
  const { t } = useI18n();
  const conversation = useConversation(conversationId);
  if (conversationId === null) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title={t("Ask about a dataset")}
        description={t(
          "Each message runs an analysis. Its results come back here, computed by Python and checked before they are shown.",
        )}
      />
    );
  }
  if (conversation.isPending) return <LoadingState label={t("Loading messages")} rows={2} />;
  if (conversation.isError) {
    return (
      <ErrorState
        error={conversation.error}
        onRetry={() => conversation.refetch()}
        retrying={conversation.isFetching}
      />
    );
  }
  return (
    <Thread
      conversation={conversation.data}
      selectedAnalysis={selectedAnalysis}
      onShowSteps={onShowSteps}
    />
  );
}

/**
 * Qual dataset fica selecionado: o que a pessoa escolheu, senão o da última
 * mensagem, senão o primeiro. Só valem datasets prontos (os da lista).
 */
function pickDataset(
  datasets: Dataset[],
  chosen: string | null,
  lastMessageDataset: string | null | undefined,
): string {
  const ready = new Set(datasets.map((item) => item.id));
  if (chosen && ready.has(chosen)) return chosen;
  if (lastMessageDataset && ready.has(lastMessageDataset)) return lastMessageDataset;
  return datasets[0]?.id ?? "";
}

/** A análise da mensagem mais recente que tem uma. */
function latestAnalysis(messages: { analysis_id?: string | null }[]): string | null {
  return [...messages].reverse().find((m) => m.analysis_id)?.analysis_id ?? null;
}

function Workspace({ projectId, datasets }: { projectId: string; datasets: Dataset[] }) {
  const { t } = useI18n();
  const wide = useMediaQuery("(min-width: 64rem)");
  const [area, setArea] = useState<Area>("chat");
  const [chosenConversation, setChosenConversation] = useState<string | null>(null);
  const [chosenDataset, setChosenDataset] = useState<string | null>(null);
  // A análise escolhida vale só para a conversa em que foi escolhida.
  const [chosenAnalysis, setChosenAnalysis] = useState<{
    conversation: string | null;
    id: string;
  }>();

  const conversations = useConversations(projectId);
  const conversationId = chosenConversation ?? conversations.data?.[0]?.id ?? null;
  const conversation = useConversation(conversationId);
  const messages = conversation.data?.messages ?? [];
  const last = messages.at(-1);

  const datasetId = pickDataset(datasets, chosenDataset, last?.dataset_id);
  const analysisId =
    (chosenAnalysis?.conversation === conversationId ? chosenAnalysis?.id : null) ??
    latestAnalysis(messages);

  function showSteps(id: string) {
    setChosenAnalysis({ conversation: conversationId, id });
    if (!wide) setArea("execution");
  }

  const chat = (
    <Chat
      projectId={projectId}
      datasets={datasets}
      datasetId={datasetId}
      onDatasetChange={setChosenDataset}
      selectedAnalysis={analysisId}
      onShowSteps={showSteps}
      conversationId={conversationId}
      onConversationChange={setChosenConversation}
    />
  );
  const context = <ContextPane datasetId={datasetId} />;
  const execution = <ExecutionPane analysisId={analysisId} />;

  if (!wide) {
    return (
      <Tabs value={area} onValueChange={(value) => setArea(value as Area)}>
        <TabsList aria-label={t("Workspace areas")}>
          <TabsTrigger value="chat">{t("Chat")}</TabsTrigger>
          <TabsTrigger value="dataset">{t("Dataset")}</TabsTrigger>
          <TabsTrigger value="execution">{t("Execution")}</TabsTrigger>
        </TabsList>
        <TabsContent value="chat">{chat}</TabsContent>
        <TabsContent value="dataset">{context}</TabsContent>
        <TabsContent value="execution">{execution}</TabsContent>
      </Tabs>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section aria-labelledby="chat-heading" className="grid gap-4">
        <h2 id="chat-heading" className="sr-only">
          {t("Chat")}
        </h2>
        {chat}
      </section>
      <div className="sticky top-6 grid max-h-[calc(100dvh-3rem)] gap-8 overflow-y-auto border-l border-border pl-8">
        <section aria-labelledby="execution-heading" className="grid gap-3">
          <SectionHeading id="execution-heading" icon={Workflow} className="text-md">
            {t("Execution")}
          </SectionHeading>
          {execution}
        </section>
        <section aria-labelledby="dataset-heading" className="grid gap-3">
          <SectionHeading id="dataset-heading" icon={Database} className="text-md">
            {t("Dataset")}
          </SectionHeading>
          {context}
        </section>
      </div>
    </div>
  );
}

export function WorkspaceView({ projectId }: { projectId: string }) {
  const { t } = useI18n();
  const project = useProject(projectId);
  const datasets = useDatasets(projectId);

  if (project.isPending) {
    return (
      <div role="status" aria-label={t("Loading workspace")} className="grid gap-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (project.isError) {
    const missing = project.error instanceof ApiError && project.error.status === 404;
    return missing ? (
      <EmptyState
        headingLevel={1}
        title={t("Project not found")}
        description={t("It may have been deleted, or the link is wrong.")}
        action={
          <Button asChild variant="secondary">
            <Link href="/projects">{t("All projects")}</Link>
          </Button>
        }
      />
    ) : (
      <ErrorState
        error={project.error}
        onRetry={() => project.refetch()}
        retrying={project.isFetching}
      />
    );
  }

  const readyDatasets = datasets.data?.filter((item) => item.status === "ready") ?? [];

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <Link
          href={`/projects/${projectId}`}
          className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {project.data.name}
        </Link>
        <PageHeader
          title={t("Workspace")}
          description={t(
            "Ask questions about this project's datasets and follow each analysis as it runs.",
          )}
        />
      </div>

      {datasets.isPending ? (
        <LoadingState label={t("Loading datasets")} rows={3} />
      ) : datasets.isError ? (
        <ErrorState
          error={datasets.error}
          onRetry={() => datasets.refetch()}
          retrying={datasets.isFetching}
        />
      ) : readyDatasets.length === 0 ? (
        <EmptyState
          icon={Database}
          title={t("No dataset is ready yet")}
          description={
            datasets.data.length > 0
              ? t(
                  "The datasets of this project are still being processed or failed. The workspace opens once one is ready.",
                )
              : t(
                  "Upload a file to this project first. Once DataMind has profiled it, you can ask about it here.",
                )
          }
          action={
            <Button asChild>
              <Link href={`/projects/${projectId}`}>{t("Go to the project")}</Link>
            </Button>
          }
        />
      ) : (
        <Workspace projectId={projectId} datasets={readyDatasets} />
      )}
    </div>
  );
}
