/**
 * Endereço da API para o next.config.ts, lido na hora do build.
 *
 * Na Vercel (ADR-0024) o repasse e o segredo ficam no vercel.json, que não
 * confere nada: sem as variáveis, o site abriria e todo pedido daria erro. Por
 * isso o build para aqui, com uma mensagem que diz o que fazer.
 */
const LOCAL_API = "http://localhost:8000";
const MIN_SECRET_LENGTH = 32; // o mesmo mínimo que a API exige

export function apiAddress(env: Record<string, string | undefined>): string {
  const address = env.API_INTERNAL_URL;
  if (!env.VERCEL) return address ?? LOCAL_API;

  if (!address || !/^https:\/\/[^/]+$/.test(address)) {
    throw new Error(
      "API_INTERNAL_URL must be the Render address, like https://datamind-api.onrender.com, " +
        "with no slash at the end. Add it in Vercel: Settings > Environment Variables.",
    );
  }
  if ((env.ORIGIN_SECRET ?? "").length < MIN_SECRET_LENGTH) {
    throw new Error(
      `ORIGIN_SECRET must have at least ${MIN_SECRET_LENGTH} characters and match the one on ` +
        "Render. Add it in Vercel: Settings > Environment Variables.",
    );
  }
  return address;
}
