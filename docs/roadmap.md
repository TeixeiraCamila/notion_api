# Roadmap: REST API Unificada com Notion como CMS

Guia passo a passo para criar uma API REST que usa o **Notion como headless CMS** (sem banco de dados próprio). O exemplo aqui é o domínio **books** (livros), mas o processo é **idêntico para qualquer item**: filmes, séries, receitas, tarefas. Basta trocar o nome do domínio e o mapeamento de propriedades.

> Foi assim que este projeto (`backend__final`) foi construído. Ele tem 3 domínios (books e entertainment seguem este padrão 1:1; finances é o caso atípico — a env aponta para uma página e os databases são filhos, ver seção 6).

---

## 1. Por que Notion como CMS?

- **Zero banco de dados**: o Notion é o armazenamento; a API só lê/escreve.
- **Frontend simples**: quem consome não precisa saber Notion; recebe JSON limpo.
- **Edição visual**: dados editáveis no Notion sem código.
- **Neste projeto**: 1 integração (API key) + 1 database por domínio (finances usa 1 API key + N databases filhos da página raiz)

### Limitações que o projeto resolve

| Limite                           | Impacto          | Solução aqui                                 |
| -------------------------------- | ---------------- | -------------------------------------------- |
| ~3 req/s por integração          | 429 em picos     | Token bucket por domínio + retry com backoff |
| Sem hard delete                  | dados somem?     | Arquiva a página (`archived: true`)          |
| Paginação cursor-based           | listas grandes   | `start_cursor` / `has_more`                  |
| Cache não persiste em serverless | cold start vazio | Cache em memória documentado como "quente"   |

---

## 2. Tecnologias, libs e dependências

### Runtime (`dependencies`)

| Pacote             | Versão | Para que                                   |
| ------------------ | ------ | ------------------------------------------ |
| `express`          | ^5     | Servidor HTTP, roteamento, middlewares     |
| `@notionhq/client` | ^4     | SDK oficial do Notion (retry embutido)     |
| `node-cache`       | ^5     | Cache em memória com TTL                   |
| `zod`              | ^4     | Validação de entrada (query, params, body) |
| `cors`             | ^2     | Controle de acesso cross-origin            |
| `dotenv`           | ^17    | Carregar variáveis de ambiente do `.env`   |

### Dev (`devDependencies`): itens 16/15 do otimizacoes.md

| Pacote                                | Para que                             |
| ------------------------------------- | ------------------------------------ |
| `eslint` + `@eslint/js` + `globals`   | Lint (flat config)                   |
| `prettier` + `eslint-config-prettier` | Formatação (rodada separada do lint) |
| `vitest` + `supertest` (futuro)       | Testes de services/controllers       |

### Documentação oficial de referência

- Notion API: https://developers.notion.com/reference
- Rate limits: https://developers.notion.com/reference/request-limits
- SDK JS: https://www.npmjs.com/package/@notionhq/client
- Express 5: https://expressjs.com/en/guide/routing.html
- Zod: https://zod.dev
- Vercel serverless: https://vercel.com/docs/functions

---

## 3. Ordem de criação de pastas e arquivos

Siga esta ordem: cada arquivo depende dos anteriores:

```
1. package.json               # inicia o projeto (ESM)
2. .env / .env.example        # credenciais
3. lib/client.js              # cliente Notion + cache global
4. lib/rateLimiter.js         # token bucket por domínio
5. lib/errors.js              # hierarquia de erros + errorHandler
6. lib/domains/index.js       # registro de domínios
7. lib/domains/books/         # o domínio em si
   ├── mappers.js             # Notion ↔ JSON da API
   ├── schema.js              # validações Zod
   ├── service.js             # lógica + cache + rate limit
   ├── controller.js          # recebe request, valida, chama service
   └── routes.js              # define os endpoints
8. server.js                  # app Express: middlewares + registra rotas
9. public/favicon.svg         # estático seguro (só o necessário)
10. vercel.json               # deploy serverless
11. docs/                     # otimizacoes, rate-limit, roadmap
12. eslint.config.js + .prettierrc   # DX (opcional, recomendado)
```

---

## 4. Passo a passo com o "porquê" de cada parte

### Passo 1: `package.json`

```json
{
  "name": "notion-api",
  "type": "module",
  "main": "server.js",
  "engines": { "node": ">=18.0.0" }
}
```

- **`"type": "module"`** → ESM nativo (import/export). O padrão moderno do Node; o Vercel suporta.
- **`engines`** → garante versão mínima (o SDK Notion e o Express 5 exigem Node 18+).

### Passo 2: variáveis de ambiente (`.env` + `.env.example`)

```env
NODE_ENV=development
PORT=3000

# Padrão de nomeação: NOTION_{DOMINIO}_API_KEY / _DATABASE_ID
NOTION_BOOKS_API_KEY=secret_...
NOTION_BOOKS_DATABASE_ID=...

# Origens permitidas no CORS (separadas por vírgula)
CORS_ORIGINS=http://localhost:5173,http://localhost:5174
```

- **Por que por domínio?** Cada integração Notion tem sua própria API key e database. Isso isola rate limit (3 req/s por chave) e dados.
- **`.env.example`** é a fonte da verdade do que o projeto precisa; nunca commitar o `.env`.

### Passo 3: `lib/client.js` (cliente + cache global)

Responsabilidades:

1. **Singleton do cliente Notion por domínio** (`getClient(domain)`): lê `NOTION_{DOMINIO}_API_KEY`, cria o `Client` uma única vez.
2. **Retry configurado no SDK**: o `@notionhq/client` já tenta de novo em 429 (e em 500/503 em GET/DELETE). Aqui ajustamos para `maxRetries: 4, initialRetryDelayMs: 500, maxRetryDelayMs: 30000`.
3. **Cache global** (`node-cache`, TTL 300s = 5min): `getCache()` e `clearCache(prefix)`.
4. **`limitedClientCall(domain, fn)`**: embrulha qualquer chamada no rate limiter.

```js
function getClient(domain) {
  const apiKey = process.env[`NOTION_${domain.toUpperCase()}_API_KEY`];
  const dbId = process.env[`NOTION_${domain.toUpperCase()}_DATABASE_ID`];
  if (!apiKey || !dbId) return null; // domínio "desligado"
  // ... cria Client com retry e guarda em clients[domain]
}
```

- **Por quê?** Evita criar conexões repetidas, concentra configuração do SDK e expõe uma API única (getClient/clearCache) para todos os services.

> ⚠️ **Lições aprendidas** (item 5 do otimizacoes.md): as **chaves de cache precisam ter o prefixo do domínio** (`books:list_*`, `books:all`, `books:getOptions`) para que `clearCache("books")` invalide tudo daquele domínio sem tocar no outro. Se misturar prefixos, mutações deixam cache obsoleto.

### Passo 4: `lib/rateLimiter.js` (token bucket por domínio)

```js
export function withRateLimit(domain, fn) {
  // bucket por domínio: 3 tokens, refill 3/s → no máx. 3 req/s
  // enfileira a chamada e o "pump" a executa quando houver token
}
```

- **Por quê?** O Notion limita ~3 req/s por integração. Em vez de esperar o 429 (retry reativo), **espaçamos proativamente** as chamadas com um token bucket (3 tokens, 3 repostos/segundo) + fila com `setTimeout`.
- **Por que por domínio?** Cada API key tem seu próprio limite: uma rajada em books não pode travar entertainment.

### Passo 5: `lib/errors.js` (hierarquia de erros)

- `AppError` (base: `statusCode` + `code`) → `NotFoundError` (404), `ValidationError` (400), `AuthenticationError` (401), `ForbiddenError` (403), `RateLimitError` (429), `NotionError` (500).
- **`mapNotionError(error, resource)`**: traduz erros do SDK (`object_not_found`, `rate_limited`, status HTTP...) para as classes acima, **preservando status/code**.
- **`errorHandler(err, req, res, next)`**: middleware final que serializa tudo em JSON padronizado (`{ error, message, code }`).

```js
throw mapNotionError(error, 'Livro'); // vira NotFoundError → 404 {"code":"NOT_FOUND"}
```

- **Por quê?** Nunca faça `throw new Error(error.message)` nos services: isso **descarta `code`/`status`** e quebra o 404. O Express 5 captura promises rejeitadas e entrega ao `errorHandler` automaticamente (controllers ficam sem try/catch).

### Passo 6: `lib/domains/index.js` (registro de domínios)

```js
const domains = [
  { name: 'books', requiredEnvVars: ['NOTION_BOOKS_API_KEY', 'NOTION_BOOKS_DATABASE_ID'] },
];
export function getDomainsInfo() {
  /* lista nome + ativo */
}
```

- **Por quê?** Centraliza quais domínios existem e o que precisam para ativar. O `server.js` usa `getDomainsInfo()` no `/` (root) e decide o que registrar.

### Passo 7: o domínio `books/` (o coração)

Padrão **Router → Controller → Service → Mapper**, com validação Zod no controller.

**`mappers.js`**: conversão Notion ↔ JSON da API.

```js
export function mapPageToBook(page) {
  /* page.properties → { id, title, status, ... } */
}
```

_Por quê?_ Isola a estrutura do Notion; se o database mudar, muda só aqui.

**`schema.js`**: validações Zod (create/update/query/params).

```js
export const createBookSchema = z.object({ title: z.string().min(1), ... })
export function formatZodError(error) { /* z → { field: [msg] } */ }
```

_Por quê?_ Entrada inválida → 400 com mensagens claras, antes de bater no Notion.

**`service.js`**: regra de negócio + cache + rate limit.

```js
export async function listBooks(options = {}) {
  const cacheKey = `books:list_${buildCacheKey(options)}`;
  if (getCache().get(cacheKey)) return getCache().get(cacheKey);
  const response = await limitedClientCall('books', () => notion.databases.query(queryOptions));
  getCache().set(cacheKey, result);
  return result;
}
```

_Por quê?_ Cada chamada ao Notion passa por `limitedClientCall`. Mutação (create/update/delete) chama `clearCache("books")`. Erro → `throw mapNotionError(error, "Livro")`.

**`controller.js`**: recebe request, valida, chama service, responde.

```js
export async function getBook(req, res) {
  const validation = bookIdParamSchema.safeParse(req.params);
  if (!validation.success) return res.status(400).json(formatZodError(validation.error));
  res.json(await bookService.fetchBookById(validation.data.id));
}
```

_Por quê?_ **Sem try/catch**: o Express 5 repassa a rejeição ao `errorHandler` global.

**`routes.js`**: mapeia método + path → controller.

```js
router.get('/all', controller.fetchAllBooks);
router.patch('/:id/content', controller.updatePageContent);
```

### Passo 8: `server.js` (app Express)

Ordem dos middlewares importa:

1. `cors` (bloqueia origens não autorizadas com **403**)
2. logger de requisições (apenas dev, idealmente)
3. `express.json` / `express.urlencoded` (limite 10mb)
4. `express.static(path.join(__dirname, "public"))`: **só `public/`**, nunca `__dirname` inteiro (risco de expor código)
5. rotas (root, health, `/api/books`, `/api/entertainment`, `/api/auth`)
6. 404 (rota não encontrada)
7. `app.use(errorHandler)`: **sempre por último**

```js
// Registra rotas do domínio apenas se configurado no .env
const booksDomain = getClient('books');
if (booksDomain) {
  const booksRouter = (await import('./lib/domains/books/routes.js')).default;
  app.use('/api/books', booksRouter);
}
```

- **Por quê?** Importação dinâmica + guarda por `getClient()` = domínio só ativa com credenciais válidas. Deploy Vercel exporta `app` (sem `listen()`), usando `NODE_ENV !== "test" && !isVercel` para o `listen` local.

### Passo 9: `public/` + `vercel.json`

- `public/` → só o favicon. Nada de código aqui.
- `vercel.json` → build `@vercel/node` e todas as rotas apontando para `server.js` (serverless function única).

### Passo 10: `docs/`

- `otimizacoes.md`: análise de riscos/oportunidades com status (este projeto usa como checklist).
- `rate-limit-notion.md`: detalhe da implementação do rate limiter.
- `roadmap.md`: este guia.

### Passo 11: DX (ESLint + Prettier)

```bash
npm i -D eslint @eslint/js globals prettier eslint-config-prettier
```

- **Flat config** (`eslint.config.js`): `js.configs.recommended` + globals do Node + `eslint-config-prettier` por último (desliga regras de formato que brigam com o Prettier).
- **Prettier rodado separado** (recomendado, não via plugin) + scripts `lint`, `lint:fix`, `format`, `format:check`.
- _Por quê?_ Um lint só não vale como formatação; os dois juntos garantem qualidade + consistência sem duplicar trabalho.

---

## 5. Técnicas-chave usadas (resumo)

| Técnica                                            | Onde                             | Por quê                                                   |
| -------------------------------------------------- | -------------------------------- | --------------------------------------------------------- |
| Singleton de cliente por domínio                   | `client.js`                      | 1 conexão/credencial por domínio                          |
| Cache em memória com TTL + invalidação por prefixo | `client.js` + services           | Menos chamadas ao Notion; invalidação isolada por domínio |
| Token bucket por domínio                           | `rateLimiter.js`                 | Evita 429 proativamente (3 req/s)                         |
| Retry com backoff                                  | SDK Notion                       | Absorve 429/5xx transitórios                              |
| Hierarquia de erros + `mapNotionError`             | `errors.js`                      | 404/401/429 reais chegam ao cliente                       |
| Controllers sem try/catch                          | `controller.js`                  | Express 5 já delega ao error handler                      |
| Validação Zod no controller                        | `schema.js`                      | 400 claro antes do Notion                                 |
| Mapeador isolado (mapper)                          | `mappers.js`                     | Mudança no Notion toca 1 arquivo                          |
| Rotas ativas só com env válida                     | `server.js` + `domains/index.js` | Domínio opcional por configuração                         |
| Soft delete (arquivar)                             | service de delete                | Notion não tem hard delete                                |
| Paginação cursor-based                             | `list*` / `fetchAll`             | `has_more` + `start_cursor`                               |

---

## 6. Como generalizar para qualquer item

Para criar um novo domínio (ex.: **movies**):

1. **Crie a integração** no Notion (developers.notion.com) e um database com as propriedades que quiser.
2. **`.env`**: `NOTION_MOVIES_API_KEY` + `NOTION_MOVIES_DATABASE_ID`.
3. **Copie a pasta `books/` → `movies/`** e renomeie:
   - `service.js`: chamadas `"books"` → `"movies"`, prefixos de cache `books:` → `movies:`, `mapNotionError(error, "Livro")` → `"Filme"`.
   - `mappers.js`: mapeie as propriedades reais do seu database (nomes no Notion).
   - `schema.js`: valide os campos que o seu item precisa.
   - `routes.js`/`controller.js`: rotas iguais, nomes novos.
4. **`domains/index.js`**: adicione `{ name: 'movies', requiredEnvVars: [...] }`.
5. **`server.js`**: registre `app.use("/api/movies", moviesRouter)` com o mesmo padrão de guarda.
6. **`README.md` / docs**: atualize a tabela de rotas e a estrutura de pastas.

> A duplicação entre domínios é intencional nesse roadmap (clareza). Se você tiver 3+ domínios, considere o item 8 do otimizacoes.md: uma **factory genérica** que recebe config (`{ nome, mappers, schema }`) e devolve service/controller/routes prontos.

> **Domínio multi-database (finances):** quando a env `*_DATABASE_ID` aponta para uma **página** em vez de um database, o domínio descobre os child databases por nome (`lib/domains/finances/discovery.js`) e mantém o mapa no cache (`finances:databases`). Cada recurso usa o próprio `createDomainService` com `resource` no prefixo de cache (`finances:expenses:all`), `getDatabaseId` resolvendo o database filho, e recursos somente leitura (Accounts/Categories) montam as rotas com `readOnly: true`. Exemplo funcional: `lib/domains/finances/`.

---

## 7. Checklist de deploy (Vercel)

- [ ] `vercel.json` com build `@vercel/node` apontando para `server.js`
- [ ] Variáveis de ambiente configuradas no painel da Vercel (todas as `NOTION_*`, `CORS_ORIGINS`)
- [ ] `NODE_ENV=production` (desliga o `listen()` e o stack no error handler)
- [ ] Lembrete: **cache em memória não sobrevive a cold starts**: cada lambda inicia vazio; o rate limiter idem. Aceitável para baixo volume; para produção maior, use cache externo (Upstash/Redis).
