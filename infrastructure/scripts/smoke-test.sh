#!/usr/bin/env bash
# Teste de fumaça do DataMind AI depois de instalar ou atualizar (ADR-0021):
# confere, pela internet, o que a pessoa usuária vai ver.
#
#   infrastructure/scripts/smoke-test.sh https://dados.exemplo.com
#   infrastructure/scripts/smoke-test.sh https://localhost caddy-root.crt
#
# O segundo argumento é a CA interna do Caddy, só para DOMAIN=localhost
# (com um domínio de verdade o certificado do Let's Encrypt já é confiável).
#
# Na demonstração grátis (ADR-0024), DEMO_API é o endereço da API no Render. O
# teste confere também que ela só responde quando o pedido passa pelo site:
#
#   DEMO_API=https://SUA-API.onrender.com \
#     infrastructure/scripts/smoke-test.sh https://SEU-SITE.vercel.app
#
# Não cria nada: só lê páginas públicas.
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <https://site> [ca certificate]" >&2
  exit 2
fi
site="${1%/}"
curl_opts=(--silent --show-error --max-time 15)
[[ $# -ge 2 ]] && curl_opts+=(--cacert "$2")

fail() { echo "FAIL: $*" >&2; exit 1; }

# 1. HTTP vira HTTPS
http_site="http://${site#https://}"
code=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$http_site/login")
[[ "$code" == "308" ]] || fail "HTTP should redirect to HTTPS (got $code)"
echo "ok   HTTP redirects to HTTPS"

# 2. A página de login abre com os cabeçalhos de segurança
headers=$(curl "${curl_opts[@]}" -D - -o /dev/null "$site/login")
# (um 404 aqui costuma ser o endereço de outra pessoa ou um que não existe)
code=$(awk 'NR == 1 {print $2}' <<< "$headers")
[[ "$code" == "200" ]] || fail "$site/login should return 200 (got $code): is this your address?"
grep -qi "^strict-transport-security:" <<< "$headers" || fail "missing Strict-Transport-Security"
grep -qi "^content-security-policy:" <<< "$headers" || fail "missing Content-Security-Policy"
# A Vercel sempre escreve "server: Vercel"; no nosso servidor ele fica escondido.
if grep -i "^server:" <<< "$headers" | grep -qvi "vercel"; then
  fail "the Server header should be hidden"
fi
echo "ok   login page over HTTPS with security headers"

# 3. A API está pronta (banco e Redis respondendo)
# (o limite maior dá tempo para a API da demonstração acordar)
curl "${curl_opts[@]}" --max-time 150 "$site/health/ready" | grep -q '"status":"ok"' ||
  fail "API is not ready"
echo "ok   API ready"

# 4. Sem login, as páginas internas mandam para o login
code=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$site/overview")
[[ "$code" == "307" ]] || fail "/overview should redirect to the login (got $code)"
echo "ok   private pages require login"

# 5. Demonstração: a API recusa quem não passa pelo site
if [[ -n "${DEMO_API:-}" ]]; then
  path="/api/v1/system/capabilities"
  code=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$site$path")
  [[ "$code" == "200" ]] || fail "the site cannot reach the API (got $code): same ORIGIN_SECRET?"
  code=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "${DEMO_API%/}$path")
  [[ "$code" == "403" ]] || fail "the API should refuse direct requests (got $code)"
  echo "ok   the API only answers to the site"
fi

echo "Smoke test passed for $site"
