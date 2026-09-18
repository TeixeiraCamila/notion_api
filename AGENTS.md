# AGENTS.md

Notion API: REST API Express 5 (ESM) que usa o Notion como CMS, com domínios Books, Entertainment e Auth. Deploy na Vercel como serverless function.

## Comandos

- `npm run dev` — servidor com hot reload (`node --watch`).
- `npm start` — modo produção.
- `npm run lint` / `npm run lint:fix` — ESLint (flat config). Rodar após edições.
- `npm run format` / `npm run format:check` — Prettier.
- **Sem test framework.** Vitest/supertest estão planejados mas não existem; não adicionar workflows de teste.

## Stack & convenções

- **ESM** (`"type": "module"`), Express 5, `@notionhq/client`, `node-cache` (TTL 300s), `zod`, `cors`, `dotenv`.
- Padrão de domínio: **Router → Controller → Service → Mapper**, com validação Zod no controller (domínios CRUD usam `lib/domains/factory.js`; domínios especiais como `auth` sobrescrevem).
- **Controllers sem try/catch** — o Express 5 repassa rejeições ao `errorHandler` global (`lib/errors.js`). Services lançam `mapNotionError(...)`/classes de erro padronizadas. Exceção pré-existente: `lib/domains/shared/users.js` tem try/catch próprio e devolve erro JSON direto.
- `server.js` exporta `app` como default (é o entrypoint que o `@vercel/node` usa no deploy); `listen()` só roda se `NODE_ENV !== 'test'` e `VERCEL !== '1'`. Não mover o `export default app`.
- Toda chamada ao Notion passa por `limitedClientCall(domain, fn)` (rate limiter 3 req/s por integração).
- Chaves de cache com prefixo do domínio (`books:list_*`); mutações chamam `clearCache(domain)`.
- Soft delete via `archived: true` (Notion não tem hard delete) — rotas `DELETE` arquivam.
- Domínio ativo **só com env válida**: `server.js` registra rotas se `getClient(domain)` retornar algo (ou, para `auth`, se `AUTH_ACCESS_CODE` + `AUTH_JWT_SECRET` existirem).
- Código de produção e **comentários em pt-BR**. Erros retornados ao cliente também em pt-BR.
- **Idioma da documentação:** `README.md` é o único arquivo em **inglês**; o resto (`docs/`, `AGENTS.md`, comentários) é **pt-BR**. Usar stop-slop ao redigir prosa do README.

## Autenticação

- `POST /api/auth/login` — valida email/nome contra um usuário `person` real do workspace + `AUTH_ACCESS_CODE` (comparação timing-safe) e emite JWT HS256 (HMAC via `node:crypto`, sem dependências). Implementação em `lib/domains/auth/`; documentação em `docs/auth.md`.
- Escritas de `books` (`POST`/`PATCH`/`DELETE`) exigem `Authorization: Bearer <token>` via `requireAuth` (em `lib/domains/auth/middleware.js`). Leituras permanecem públicas.
- `requireAuth` só protege `books` — escritas de `entertainment` são públicas (decisão conforme roadmap em `docs/auth.md`). Não replicar auth no entretenimento sem decisão explícita.
- O header `X-User-Id` citado em `docs/api-reference.md` **não existe no código** — nunca foi implementado. Não replicar.

## Gotchas (verificados; não "corrigir" às cegas)

- Usuários do workspace Notion (`GET /api/users`) **não aceitam campos personalizados** — não dá para guardar senha/código neles.
- Rate limit é por domínio de integração; para chamadas de usuário, usar o mesmo domínio que alimenta `getUserClient()` (books → entertainment), não criar bucket novo.
- Cache em memória **não sobrevive a cold start** na Vercel — daí tokens stateless (JWT), nunca sessão em memória.
- Erros de lint pré-existentes em `lib/domains/books/service.js` (variável `domain` e `fetchAllBooks` não definidos) — não introduzidos por edições recentes, corrigir com cuidado. Nota de runtime: `getBookStats()` chama `fetchAllBooks` → `GET /api/books/stats` retorna 500; o `fetchAll` da factory já está no escopo do módulo (via destructuring) e é a substituição óbvia.

## Segredos

- `.env` é gitignored; nunca commitar. `AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET` do `.env` local são de dev — em produção, configurar no painel da Vercel.
- `.env.example` é a fonte da verdade do que o projeto precisa.

## Arquivos-chave

- `server.js` — entry point, middlewares globais, registro dinâmico de domínios.
- `lib/domains/index.js` — registro de domínios + `getDomainsInfo()`.
- `lib/client.js` — singleton do cliente Notion, cache global, `getUserClient`, `limitedClientCall`.
- `lib/domains/auth/*` — domínio de autenticação (login, token, middleware).
- `docs/` — `architecture.md`, `api-reference.md`, `auth.md`, `roadmap.md`, `rate-limit-notion.md`, `otimizacoes.md`.