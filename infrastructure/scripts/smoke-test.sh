#!/usr/bin/env bash
# Teste de fumaça do DataMind AI depois de instalar ou atualizar (ADR-0021):
# confere, pela internet, o que a pessoa usuária vai ver.
#
#   infrastructure/scripts/smoke-test.sh https://dados.exemplo.com
#   infrastructure/scripts/smoke-test.sh https://localhost caddy-root.crt
#
# O segundo argumento é a CA interna do Caddy, só para DOMAIN=localhost
# (com um domínio de verdade o certificado do Let's Encrypt já é confiável).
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
grep -q "^HTTP/[0-9.]* 200" <<< "$headers" || fail "login page did not return 200"
grep -qi "^strict-transport-security:" <<< "$headers" || fail "missing Strict-Transport-Security"
grep -qi "^content-security-policy:" <<< "$headers" || fail "missing Content-Security-Policy"
if grep -qi "^server:" <<< "$headers"; then fail "the Server header should be hidden"; fi
echo "ok   login page over HTTPS with security headers"

# 3. A API está pronta (banco e Redis respondendo)
curl "${curl_opts[@]}" "$site/health/ready" | grep -q '"status":"ok"' || fail "API is not ready"
echo "ok   API ready"

# 4. Sem login, as páginas internas mandam para o login
code=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$site/overview")
[[ "$code" == "307" ]] || fail "/overview should redirect to the login (got $code)"
echo "ok   private pages require login"

echo "Smoke test passed for $site"
