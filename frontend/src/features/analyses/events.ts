"use client";

/**
 * Eventos ao vivo de uma análise (SSE, ADR-0017).
 *
 * O ``EventSource`` do navegador abre uma conexão que fica recebendo
 * mensagens do servidor. Se ela cair, o próprio navegador reconecta e envia o
 * número do último evento recebido (``Last-Event-ID``), então nada se perde
 * nem se repete.
 *
 * A cada evento, pedimos ao TanStack Query para buscar a análise de novo
 * (é ela que traz os resultados). Se o stream não funcionar, a tela volta a
 * consultar a análise a cada 2 segundos (plano B).
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api } from "@/services/api-client";

import { analysisKeys, isActive, type AnalysisDetail } from "./api";

export interface AnalysisEvent {
  sequence: number;
  event_type: string;
  task_key: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

/** live: recebendo; connecting: (re)conectando; closed: terminou; fallback: plano B. */
export type StreamState = "connecting" | "live" | "closed" | "fallback";

export const EVENT_TYPES = [
  "analysis.planning",
  "analysis.planned",
  "task.started",
  "task.completed",
  "task.failed",
  "task.skipped",
  "analysis.completed",
  "analysis.failed",
  "analysis.cancelled",
] as const;

const FINAL_EVENTS = new Set(["analysis.completed", "analysis.failed", "analysis.cancelled"]);

/** Junta eventos novos aos que já temos, sem repetir e em ordem. */
export function mergeEvents(
  current: readonly AnalysisEvent[],
  incoming: readonly AnalysisEvent[],
): AnalysisEvent[] {
  const bySequence = new Map(current.map((event) => [event.sequence, event]));
  for (const event of incoming) bySequence.set(event.sequence, event);
  return [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
}

/** Confere, pelo caminho normal da API, se a análise ainda pode ser lida. */
async function canReadAnalysis(analysisId: string): Promise<boolean> {
  try {
    const { response } = await api.GET("/api/v1/analyses/{analysis_id}", {
      params: { path: { analysis_id: analysisId } },
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function useAnalysisEvents(analysisId: string): {
  events: AnalysisEvent[];
  state: StreamState;
} {
  const queryClient = useQueryClient();
  // Os eventos ficam guardados junto do id da análise: ao trocar de análise
  // (no workspace), os eventos da anterior não aparecem na nova.
  const [received, setReceived] = useState<{ id: string; events: AnalysisEvent[] }>({
    id: analysisId,
    events: [],
  });
  const [stream, setStream] = useState<{ id: string; state: StreamState }>(() => ({
    id: analysisId,
    state: typeof EventSource === "undefined" ? "fallback" : "connecting",
  }));

  useEffect(() => {
    if (typeof EventSource === "undefined") return; // navegador sem SSE: plano B
    let source: EventSource | null = null;
    let stopped = false;
    let retried = false;
    const setState = (state: StreamState) => setStream({ id: analysisId, state });

    const stop = (next: StreamState) => {
      source?.close();
      setState(next);
    };
    const finished = () => {
      const analysis = queryClient.getQueryData<AnalysisDetail>(analysisKeys.detail(analysisId));
      return analysis !== undefined && !isActive(analysis);
    };

    const open = () => {
      source = new EventSource(`/api/v1/analyses/${analysisId}/events`);
      const current = source;
      current.onopen = () => setState("live");

      const onEvent = (message: MessageEvent<string>) => {
        const event = JSON.parse(message.data) as AnalysisEvent;
        setReceived((previous) => ({
          id: analysisId,
          events: previous.id === analysisId ? mergeEvents(previous.events, [event]) : [event],
        }));
        void queryClient.invalidateQueries({ queryKey: analysisKeys.detail(analysisId) });
        if (FINAL_EVENTS.has(event.event_type)) stop("closed");
      };
      for (const type of EVENT_TYPES) current.addEventListener(type, onEvent);

      current.onerror = () => {
        if (current.readyState === EventSource.CLOSED) {
          // O servidor recusou a conexão (ex.: sessão expirada) ou a página
          // está sendo fechada/recarregada. Não renovamos a sessão às cegas:
          // uma renovação interrompida pelo recarregamento troca o token no
          // servidor sem o navegador guardar o novo, e a pessoa sai da conta.
          // Fazemos uma consulta comum; o cliente da API só renova a sessão se
          // o servidor responder que o token expirou. Se der certo, abrimos de
          // novo (uma vez); senão, fica o plano B.
          if (retried) return stop("fallback");
          retried = true;
          void canReadAnalysis(analysisId).then((ok) => {
            if (stopped) return;
            if (ok) open();
            else setState("fallback");
          });
          return;
        }
        // A conexão caiu ou o servidor fechou: o navegador reconecta sozinho,
        // a não ser que a análise já tenha terminado.
        if (finished()) stop("closed");
        else setState("connecting");
      };
    };

    open();
    return () => {
      stopped = true;
      source?.close();
    };
  }, [analysisId, queryClient]);

  return {
    events: received.id === analysisId ? received.events : [],
    // Logo após trocar de análise, o estado guardado ainda é o da anterior.
    state:
      typeof EventSource === "undefined"
        ? "fallback"
        : stream.id === analysisId
          ? stream.state
          : "connecting",
  };
}
