/**
 * Percebe quando o servidor está "acordando" (ADR-0024).
 *
 * Na hospedagem grátis a API dorme depois de 15 minutos sem visitas e leva
 * cerca de um minuto para voltar. Sem um aviso, a tela pareceria travada.
 *
 * A regra: um pedido que passa de 3 segundos sem resposta, quando a API não
 * responde a nada há mais de 10 minutos. Um pedido lento no meio do uso (um
 * envio grande, um PDF) não conta: ali o servidor está acordado.
 */
import { useSyncExternalStore } from "react";

export const SLOW_AFTER_MS = 3_000;
const AWAKE_FOR_MS = 10 * 60_000;
const GATEWAY_STATUSES = new Set([502, 503, 504]);

let lastAnswer: number | null = null;
let waking = false;
const listeners = new Set<() => void>();

function setWaking(value: boolean) {
  if (waking === value) return;
  waking = value;
  for (const listener of listeners) listener();
}

/** Quem respondeu foi a hospedagem, e não a API: ela sempre envia o seu X-Request-ID. */
function answeredByGateway(response: Response): boolean {
  return GATEWAY_STATUSES.has(response.status) && !response.headers.has("x-request-id");
}

/** O mesmo que `fetch`, observando quanto o servidor demora a responder. */
export async function watchedFetch(input: RequestInfo | URL, init?: RequestInit) {
  const timer = setTimeout(() => {
    if (lastAnswer === null || Date.now() - lastAnswer > AWAKE_FOR_MS) setWaking(true);
  }, SLOW_AFTER_MS);
  try {
    const response = await fetch(input, init);
    if (answeredByGateway(response)) {
      setWaking(true);
    } else {
      lastAnswer = Date.now();
      setWaking(false);
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}

export function useServerWaking(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => waking,
    () => false,
  );
}

/** Só para os testes: volta ao estado de uma página recém-aberta. */
export function resetServerStatus() {
  lastAnswer = null;
  setWaking(false);
}
