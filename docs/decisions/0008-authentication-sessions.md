# ADR-0008 — Autenticação: JWT em cookies httpOnly com refresh rotativo

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
A especificação pede JWT com access e refresh tokens, Argon2 ou bcrypt,
proteção contra XSS/CSRF e gerenciamento de sessões nas configurações.

## Decisão
- Senhas com **Argon2id** (`argon2-cffi`), parâmetros configuráveis.
- **Access token** JWT curto (15 min) e **refresh token** opaco e aleatório
  (30 dias), ambos em **cookies `httpOnly`, `Secure`, `SameSite=Lax`**.
  Nenhum token fica em `localStorage`, reduzindo o impacto de XSS.
- O refresh token é guardado como **hash** na tabela `user_sessions`, com
  *rotação a cada uso* e **detecção de reuso**: um refresh já usado revoga a
  família inteira de sessões.
- **CSRF:** padrão *double submit* — cookie legível `csrf_token` + header
  `X-CSRF-Token` obrigatório em métodos que alteram estado.
- O frontend chama a API **pela mesma origem** (rewrite do Next.js para
  `/api`), então cookies funcionam sem CORS permissivo. CORS fica restrito à
  origem configurada.
- Recuperação de senha: token de uso único, com hash e expiração. Como não há
  servidor de e-mail configurado, o envio passa por uma interface `Mailer`;
  a implementação padrão em desenvolvimento **registra o link no log do
  servidor**, de forma documentada, e não finge que um e-mail foi enviado.
  Um `SmtpMailer` é ativado quando `SMTP_*` estiver configurado.

## Alternativas consideradas
- **Tokens no `localStorage`:** expostos a XSS.
- **NextAuth/Auth.js:** duplicaria a autenticação que o backend precisa ter de
  qualquer forma para a API.

## Consequências
- Logout e "encerrar outras sessões" revogam sessões no banco de imediato
  (o access token expira em até 15 min).
- Todas as requisições mutáveis do frontend enviam o header CSRF.
