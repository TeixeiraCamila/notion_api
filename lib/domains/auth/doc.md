# Domínio `auth`

Autenticação da API: login contra usuários reais do workspace Notion + código de
acesso, emitindo um JWT HS256 usado como `Bearer token` nas escritas de todos os
demais domínios. Montado em `/api/auth`.

Não usa a factory: é um domínio especial (sem CRUD no Notion, só identidade).

## Arquivos

| Arquivo         | O que faz                                                                                 | Exports                                                      |
| --------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `routes.js`     | 2 rotas: login público e identidade da sessão                                             | `router` (default)                                           |
| `controller.js` | Valida corpo com Zod e delega ao service; sem `try/catch` (Express 5 → `errorHandler`)    | `handle_login`, `handle_me`                                  |
| `schema.js`     | Schema do corpo de `POST /login` (`email` + `codigo`)                                     | `login_schema`                                               |
| `service.js`    | Compara código com `AUTH_ACCESS_CODE` e email com usuários reais do Notion; emite o token | `login({ email, codigo })`                                   |
| `token.js`      | JWT HS256 com HMAC via `node:crypto` (sem dependências externas)                          | `sign_token(payload, secret)`, `verify_token(token, secret)` |
| `middleware.js` | Exige `Authorization: Bearer <token>` válido e anexa o payload em `req.user`              | `require_auth(req, _res, next)`                              |

## Rotas

| Método | Caminho           | Auth           | Descrição                                        |
| ------ | ----------------- | -------------- | ------------------------------------------------ |
| `POST` | `/api/auth/login` | pública        | Corpo `{ email, codigo }` → `{ token, user }`    |
| `GET`  | `/api/auth/me`    | `require_auth` | Devolve `{ user: { id, name, nivel } }` do token |

## Fluxo do login

1. Controller valida o corpo com `login_schema` (400 em erro, msg pt-BR).
2. Service confere **primeiro** o `codigo` contra `AUTH_ACCESS_CODE`
   (comparação _timing-safe_) — antes do email, para a resposta não confirmar
   quais emails existem no workspace.
3. Busca o usuário por email em `notion.users.list()`; só `person` autentica
   (bots são ignorados). Rate limit no bucket do domínio `books` (mesma
   integração/API key do `get_user_client`).
4. `sign_token` assina JWT com `AUTH_JWT_SECRET` (payload `sub`, `name`, `nivel`,
   `iat`, `exp`).
5. Controller responde com `{ token, user }`.

## Observações e gotchas

- **Stateless**: o JWT sobrevive a _cold start_ da Vercel — nunca usar sessão em memória.
- `require_auth` é importado por books, entertainment e finances
  (`write_middlewares: [require_auth]`) — é a proteção padrão de toda escrita.
- Usuários do workspace **não aceitam campos personalizados**: não dá para guardar
  senha/código neles (ver `AGENTS.md`).
- Docs relacionados: `docs/auth.md` (detalhamento da API de auth).
