# AGENTS.md: notion_api

Backend REST Express 5 (ESM) que usa o Notion como CMS, com domínios Books, Entertainment e Auth. É o ponto único de conexão dos frontends `book_journal`, `dashboard_journal` e `no_sleep_land` com o Notion. Deploy na Vercel como serverless function.

## Convenções comuns a todos os projetos

### Idioma

- Código de produção, comentários e erros retornados ao cliente: **pt-BR**.
- README.md é o único arquivo de documentação em **inglês** (onde aplicável); o restante (`docs/`, `AGENTS.md`, comentários) é pt-BR.

### Commits (Conventional Commits)

Formato:

```
<type>(<escopo opcional>): <descrição em português>
```

- `feat:` nova funcionalidade
- `fix:` correção de bug
- `refactor:` refatoração sem mudança de comportamento
- `docs:` documentação
- `chore:` manutenção (deps, config, etc.)
- `style:` formatação/CSS sem mudança de lógica

Regras:

- **Só commitar quando o usuário pedir explicitamente** ("faça commit", "commita", "comita"...)
- Commits atômicos: um commit por funcionalidade/mudança lógica
- Merge commits: manter o padrão gerado pelo Git
- **A cada 5 commits locais** (desde o último push), rodar `git pull` automaticamente

### Comentários

- Explicam o _que_ e o _porquê_, não o _como_ (o código já mostra o como)
- Topo de arquivo: 1 linha descrevendo a responsabilidade
- Topo de função/componente: 1–2 linhas
- Inline: reservado para lógica não óbvia ou decisão de design
- Marcadores visuais em logs: ✅ ❌ 🔍 ⚡ 📝
- Máximo 3 linhas por comentário

### JavaScript

- Identificadores próprios (variáveis, funções e parâmetros) em **snake_case**
- Componentes, chaves de dados/API e APIs de bibliotecas seguem a convenção do ecossistema

## Comandos

- `npm run dev`: servidor com hot reload (`node --watch`).
- `npm start`: modo produção.
- `npm run lint` / `npm run lint:fix`: ESLint (flat config). Rodar após edições.
- `npm run format` / `npm run format:check`: Prettier.
- **Sem test framework.** Vitest/supertest estão planejados mas não existem; não adicionar workflows de teste.

## Stack & convenções

- **ESM** (`"type": "module"`), Express 5, `@notionhq/client`, `node-cache` (TTL 300s), `zod`, `cors`, `dotenv`.
- Padrão de domínio: **Router → Controller → Service → Mapper**, com validação Zod no controller (domínios CRUD usam `lib/domains/factory.js`; domínios especiais como `auth` sobrescrevem).
- **Controllers sem try/catch**: o Express 5 repassa rejeições ao `errorHandler` global (`lib/errors.js`). Services lançam `mapNotionError(...)`/classes de erro padronizadas. Exceção pré-existente: `lib/domains/shared/users.js` tem try/catch próprio e devolve erro JSON direto.
- `server.js` exporta `app` como default (é o entrypoint que o `@vercel/node` usa no deploy); `listen()` só roda se `NODE_ENV !== 'test'` e `VERCEL !== '1'`. Não mover o `export default app`.
- Toda chamada ao Notion passa por `limitedClientCall(domain, fn)` (rate limiter 3 req/s por integração).
- Chaves de cache com prefixo do domínio (`books:list_*`); mutações chamam `clearCache(domain)`.
- Soft delete via `archived: true` (Notion não tem hard delete): rotas `DELETE` arquivam.
- Domínio ativo **só com env válida**: `server.js` registra rotas se `getClient(domain)` retornar algo (ou, para `auth`, se `AUTH_ACCESS_CODE` + `AUTH_JWT_SECRET` existirem).
- Código de produção e **comentários em pt-BR**. Erros retornados ao cliente também em pt-BR.
- **Idioma da documentação:** `README.md` é o único arquivo em **inglês**; o resto (`docs/`, `AGENTS.md`, comentários) é **pt-BR**. Usar stop-slop ao redigir prosa do README.

## Autenticação

- `POST /api/auth/login`: valida email contra um usuário `person` real do workspace + `AUTH_ACCESS_CODE` (comparação timing-safe) e emite JWT HS256 (HMAC via `node:crypto`, sem dependências). O código é conferido **antes** de procurar o usuário, para a resposta não enumerar emails do workspace. Implementação em `lib/domains/auth/`; documentação em `docs/auth.md`.
- **Todas** as escritas (`books` e `entertainment`: `POST`/`PATCH`/`DELETE`/`PATCH /:id/status`) exigem `Authorization: Bearer <token>` via `requireAuth` (em `lib/domains/auth/middleware.js`). Leituras permanecem públicas.
- **Middleware de rota se define em `create_domain_routes({ write_middlewares: [...] })`.** Reescrever `router.post(...)` depois da factory é código morto: o Express casa a primeira camada registrada no path. Foi assim que o `requireAuth` de `books` ficou anos sem rodar.
- O header `X-User-Id` citado em `docs/api-reference.md` **não existe no código**: nunca foi implementado. Não replicar.

## Gotchas (verificados; não "corrigir" às cegas)

- Usuários do workspace Notion **não aceitam campos personalizados**: não dá para guardar senha/código neles. Por isso o login confere o email contra `notion.users.list()` e o código contra `AUTH_ACCESS_CODE`.
- Rate limit é por domínio de integração; para chamadas de usuário, usar o mesmo domínio que alimenta `getUserClient()` (books → entertainment), não criar bucket novo.
- Cache em memória **não sobrevive a cold start** na Vercel: daí tokens stateless (JWT), nunca sessão em memória.
- O Express casa a **primeira** camada registrada no path: rota GET fixa registrada **depois** de `/:id` é código morto. Por isso `/stats` entra em `extra_get_routes` (`create_domain_routes`), nunca em `router.get()` avulso depois da factory.
- `get_book_stats` usa `fetch_all()` da factory (já no escopo do módulo via destructuring em `books/service.js`). Historicamente chamou `fetchAllBooks`, que não existe, e `GET /api/books/stats` respondia 500. Corrigido — não reintroduzir o nome.
- `book_id_param_schema` (books e entertainment) aceita qualquer string: um id inválido gera 400 com a mensagem do Notion em inglês, o que fura a regra de erro em pt-BR. Pendente: trocar por `z.uuid()`.
- `error_handler` **não** devolve `err.stack` no corpo da resposta (a pilha vai para o `console.error`). Não reintroduzir: em resposta JSON ela entrega ao cliente os caminhos do projeto.

## Segredos

- `.env` é gitignored; nunca commitar. `AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET` do `.env` local são de dev: em produção, configurar no painel da Vercel.
- `.env.example` é a fonte da verdade do que o projeto precisa.

## Arquivos-chave

- `server.js`: entry point, middlewares globais, registro dinâmico de domínios.
- `lib/domains/index.js`: registro de domínios + `getDomainsInfo()`.
- `lib/client.js`: singleton do cliente Notion, cache global, `getUserClient`, `limitedClientCall`.
- `lib/domains/auth/*`: domínio de autenticação (login, token, middleware).
- `docs/`: `architecture.md`, `api-reference.md`, `auth.md`, `roadmap.md`, `rate-limit-notion.md`, `otimizacoes.md`.
