# Kanban — notion_api

Backend REST Express 5 (ESM) que usa o Notion como CMS. Domínios: **books**, **entertainment**, **finances**, **auth**.

Colunas: **Completo** · **Em desenvolvimento** · **Em pausa** · **Pode ser útil**

## Completo

- **CRUD de Books** — rotas REST geradas pela factory (`lib/domains/books/routes.js`).
- **CRUD de Entertainment** — mesma estrutura para `/api/entertainment`.
- **Busca por título/autor/gênero** — `?searchBy=title|author|genre` e filtro `?genres=A,B` (OR).
- **Status isolado do Entertainment** — `PATCH /api/entertainment/:id/status` valida contra as opções reais do Notion.
- **Estatísticas de livros** — `GET /api/books/stats` (contagens, páginas, ratings, top autores/gêneros, leituras por ano).
- **Finalizados no ano** — `GET /api/books/finished-this-year` e a equivalente do entertainment.
- **Domínio Finances multi-database** — 5 databases-filhos descobertos por nome sob a página raiz (`finances/discovery.js`).
- **Parcelamento de despesas em lote** — `POST /api/finances/expenses/installments` com distribuição em centavos, clamp de último dia e self-relation `Compra`.
- **Resumo de cartão** — `GET /api/finances/cartao` (limite/usado/disponível/fatura do mês).
- **Enriquecimento de relações** — `contaData`/`categoriasData`/`compraData` sem chamadas extras no front.
- **Autenticação por código + JWT HS256** — `POST /api/auth/login` e `GET /api/auth/me`, JWT via `node:crypto`.
- **Proteção das escritas** — `require_auth` aplicado na factory via `write_middlewares`.
- **Rate limit + retry** — token bucket 3 req/s (`lib/rateLimiter.js`) e retry do SDK (`lib/client.js`).
- **Cache com prefixo por domínio/recurso** — invalidação por prefixo (`books:*`, `finances:expenses:*`).
- **Hierarquia de erros** — classes padronizadas + `error_handler` + `map_notion_error` (`lib/errors.js`).
- **Factory genérica** — fim da duplicação books/entertainment (`lib/domains/factory.js`).
- **Segurança de static e CORS** — `public/` apenas, 403 em origem bloqueada.
- **ESLint + Prettier** — `npm run lint` / `npm run format`.
- **Documentação por domínio** — `docs/` (architecture, api-reference, auth, roadmap, rate-limit) e `doc.md` em cada domínio.
- **Scripts utilitários do Notion** — export, setup e seed de finances.

## Em desenvolvimento

- **Endpoints de conteúdo do Books** — `append_page_content` e `update_page_content` prontos, mas **sem rota** (schema `create_content_schema` sem uso).
- **Estatísticas de Finances** — `cashflow_stats`, `categories_stats` e `resumo_stats` têm schema, mas **sem service nem rota**.
- **Cache distribuído** — limitação serverless documentada; back externo (Redis/Upstash) ainda não implementado.
- **Validação de ID por UUID** — finances já usa `z.uuid`; books e entertainment ainda aceitam string livre.

## Em pausa

- **Rotas de conteúdo do Books** — serviço e schema escritos, feature parada antes de virar endpoint.
- **`GET /api/users`** — domínio removido por segurança (não expor emails do workspace); há referências residuais em docs.
- **Header `X-User-Id`** — citado em docs antigas, nunca existiu no código.
- **Roadmap do README não iniciado** — paginação por número de página, upload para CDN, logs estruturados, webhooks de sync, multi-usuário com permissões, CLI de domínios.

## Pode ser útil

- **Paralelizar `update_page_content`** — hoje deleta blocos em loop `await` sequencial.
- **Single-flight no cache** — coalescer requests em cache frio (evitar stampede).
- **Limitar payload de `/all` e `/stats`** — risco de estourar o limite do serverless.
- **Remover clones no hot path** — `safe_clone` e `JSON.parse(JSON.stringify())` são desnecessários.
- **Adicionar testes** — vitest + supertest (hoje não há framework).
- **Logs condicionados ao ambiente** — hoje loga toda request em produção.
- **Validação de env no boot** — domínios ativam silenciosamente sem credenciais.
- **Trocar `book_id_param_schema`/`entertainment_id_param_schema` por `z.uuid()`** — hoje vaza erro do Notion em inglês.
- **Atualizar docs estale** — refs a `shared/users.js` inexistente, bucket `users`, item 16 do `otimizacoes.md` já resolvido.
- **Rate limit em `/auth/login`** — frear força bruta.
- **Sessão em cookie HTTP-only + CSRF** — tirar o token do alcance do JS.
- **Rotacionar `AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET`** — vazaram no histórico git.
- **Limpar o campo morto `quest`** — ainda nos schemas do entertainment.
- **Corrigir `.env.example`** — mistura cercas Markdown com o conteúdo.
