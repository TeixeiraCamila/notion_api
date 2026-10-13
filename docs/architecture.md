# Guia de Arquitetura

Visão geral da arquitetura do projeto, padrões usados e como estender com novos domínios.

## Visão Geral

```
server.js                         ← Entry point, middlewares, registro dinâmico de rotas
lib/
├── client.js                     ← Singleton Notion por domínio + cache + rate limit call
├── rateLimiter.js                ← Token bucket por domínio (3 req/s)
├── errors.js                     ← Hierarquia de erros + errorHandler Express
└── domains/
    ├── factory.js                ← Factory genérica: service + controller + routes
    ├── index.js                  ← Registro de domínios + getDomainsInfo()
    ├── shared/
    │   ├── validation.js         ← formatZodError (centralizado)
    ├── books/                    ← Domínio de livros
    │   ├── service.js            ← createDomainService + extensões
    │   ├── controller.js         ← createDomainController + getStats
    │   ├── routes.js             ← createDomainRoutes + /stats
    │   ├── schema.js             ← Schemas Zod (create, update, query, params)
    │   └── mappers.js            ← Notion page ↔ objeto do app
    └── entertainment/            ← Domínio de entretenimento (mesma estrutura)
        ├── service.js
        ├── controller.js
        ├── routes.js
        ├── schema.js
        └── mappers.js
    └── finances/                 ← Domínio multi-database (a env aponta para uma página)
        ├── discovery.js          ← Descobre child databases por nome (cache `finances:databases`)
        ├── mappers.js            ← 5 pares de mapeamento (Expenses, Incomes, Transfers, Accounts, Categories)
        ├── schema.js             ← Schemas Zod por recurso + /cartao
        ├── service.js            ← createDomainService por recurso + get_cartao
        ├── controller.js         ← Controllers da factory + get_cartao_handler
        └── routes.js             ← Sub-routers por recurso + /cartao
```

## Padrão de Domínio

Cada domínio segue o fluxo **Router → Controller → Service → Mapper**, com validação Zod na camada de controller.

### Camadas

| Camada         | Responsabilidade                                      | Arquivo         |
| -------------- | ----------------------------------------------------- | --------------- |
| **Routes**     | Mapeia método HTTP + path → handler do controller     | `routes.js`     |
| **Controller** | Valida entrada (Zod), chama service, formata resposta | `controller.js` |
| **Service**    | Lógica de negócio, cache, rate limit, chamadas Notion | `service.js`    |
| **Mapper**     | Converte objetos Notion ↔ formato da API              | `mappers.js`    |
| **Schema**     | Validação de entrada com Zod                          | `schema.js`     |

### Fluxo de uma requisição

```
Request HTTP
  → Router (routes.js)
    → Controller (controller.js): valida com Zod
      → Service (service.js): cache check → rate limit → Notion API
        → Mapper (mappers.js): converte response do Notion
      ← Retorna objeto mapeado
    ← Controller formata resposta JSON
  ← Response HTTP
```

## Factory Genérica (`lib/domains/factory.js`)

A factory elimina ~90% de duplicação entre domínios gerando as 3 camadas a partir de configuração declarativa.

### O que cada factory gera

| Factory                  | Gera                                                                      |
| ------------------------ | ------------------------------------------------------------------------- |
| `createDomainService`    | `list`, `getById`, `fetchAll`, `create`, `update`, `remove`, `getOptions` |
| `createDomainController` | 7 handlers Express com validação Zod                                      |
| `createDomainRoutes`     | 7 rotas REST padrão                                                       |

### Configuração do Service

```js
createDomainService({
  domainName: 'books', // Chave do domínio (lê NOTION_BOOKS_* do .env)
  label: 'Livro', // Nome legível para mensagens de erro
  mapPage: mapPageToBook, // Mapper Notion → objeto do app
  mapProperties: mapBookToNotionProperties, // Mapper app → propriedades Notion
  buildFilters, // Função que gera filtros Notion a partir dos params
  defaultPageSize: 20, // PageSize padrão (máx: 100)
  sort: [{ property: 'Name', direction: 'ascending' }],
});
```

Opções extras usadas por domínios **multi-recurso** (finances):

- `resource`: entra no prefixo das chaves de cache (`finances:expenses:all`, `finances:accounts:all`) para recursos do mesmo domínio não colidirem
- `getDatabaseId` (async): resolve o database do recurso em vez de usar o `databaseId` da env. Finances usa a descoberta de child databases
- `readOnly` (em `createDomainRoutes`): não registra `POST`/`PATCH`/`DELETE` (Accounts e Categories em finances)

### Configuração do Controller

```js
createDomainController(service, {
  createSchema: createBookSchema, // Zod schema para POST body
  updateSchema: updateBookSchema, // Zod schema para PATCH body
  idParamSchema: bookIdParamSchema, // Zod schema para :id param
  listQuerySchema: listBooksQuerySchema, // Zod schema para query string
});
```

### Rotas geradas automaticamente

| Método | Path       | Handler      | Descrição             |
| ------ | ---------- | ------------ | --------------------- |
| GET    | `/`        | `list`       | Lista com paginação   |
| GET    | `/all`     | `getAll`     | Todos os registros    |
| GET    | `/options` | `getOptions` | Opções do schema      |
| GET    | `/:id`     | `getById`    | Busca por ID          |
| POST   | `/`        | `create`     | Cria registro (201)   |
| PATCH  | `/:id`     | `update`     | Atualiza registro     |
| DELETE | `/:id`     | `remove`     | Arquiva (soft delete) |

> **Importante:** rotas fixas (`/all`, `/options`) são registradas **antes** de `/:id` para evitar conflito de roteamento.

## Cache

### Estratégia

- **Backend:** `node-cache` com TTL de 300s (5 min)
- **Chaves:** prefixo de domínio (`books:list_*`, `books:all`, `books:getOptions`). Em domínios multi-recurso (finances) o prefixo leva o recurso: `finances:expenses:*`, `finances:accounts:*`, além do mapa de discovery `finances:databases`
- **Invalidação:** `clear_cache(domain_name)` usa `flush_by_prefix`: após create/update/delete, todas as chaves do domínio são limpas

### Limitação no Vercel

Em serverless (Vercel), cada cold start zera o cache do processo. O cache só é efetivo em execução local ou em warm instances. Para cache distribuído, considerar Upstash/Redis.

## Rate Limiting

- **Mecanismo:** Token bucket por domínio (3 tokens, refill 3/s)
- **Chave:** `books`, `entertainment`, `finances` (cada domínio = 1 integração Notion = 1 limite de 3 req/s; o login de auth reusa o bucket de `books`, com fallback `entertainment`)
- **Uso:** toda chamada ao Notion passa por `limited_client_call(domain, fn)`
- **Fila:** chamadas excedentes aguardam o próximo token em vez de falhar

Ver detalhes em `docs/rate-limit-notion.md`.

## Tratamento de Erros

### Hierarquia de erros (`lib/errors.js`)

```
AppError (500, INTERNAL_ERROR)
├── NotFoundError (404, NOT_FOUND)
├── ValidationError (400, VALIDATION_ERROR)
├── NotionError (500, NOTION_ERROR)
├── AuthenticationError (401, AUTHENTICATION_ERROR)
├── ForbiddenError (403, FORBIDDEN)
└── RateLimitError (429, RATE_LIMITED)
```

### Mapeamento de erros do Notion

`mapNotionError(error, resource)` converte erros da API Notion para as classes acima:

| Erro Notion                 | Classe mapeada        | Status |
| --------------------------- | --------------------- | ------ |
| `object_not_found` / 404    | `NotFoundError`       | 404    |
| `unauthorized` / 401        | `AuthenticationError` | 401    |
| `restricted_resource` / 403 | `ForbiddenError`      | 403    |
| `validation_error` / 400    | `ValidationError`     | 400    |
| `rate_limited` / 429        | `RateLimitError`      | 429    |
| Outros                      | `NotionError`         | 500    |

### Fluxo de erro

```
Service throw mapNotionError(error)
  → Express 5 captura a rejeição (sem try/catch no controller)
    → errorHandler(err, req, res, next)
      → Resposta JSON: { error, message, code }
      → Em development: inclui stack trace
```

## Como Adicionar um Novo Domínio

### 1. Criar a estrutura de pastas

```
lib/domains/{nome}/
├── mappers.js
├── schema.js
├── service.js
├── controller.js
└── routes.js
```

### 2. `mappers.js`: definir mapeamento Notion ↔ app

```js
export function mapPageToItem(page) {
  const p = page.properties;
  return {
    id: page.id,
    name: p.Name?.title?.[0]?.plain_text || 'Sem título',
    // ... mapear propriedades do Notion
  };
}

export function mapItemToNotionProperties(data) {
  const properties = {};
  if (data.name !== undefined) {
    properties.Name = { title: [{ text: { content: data.name } }] };
  }
  // ... mapear campos do app para propriedades Notion
  return properties;
}
```

### 3. `schema.js`: definir schemas Zod

```js
import { z } from 'zod';
import { formatZodError } from '../shared/validation.js';

export const createItemSchema = z.object({
  name: z.string({ error: 'Nome é obrigatório' }),
  // ... campos obrigatórios
});

export const updateItemSchema = z.object({
  name: z.string().optional(),
  // ... todos opcionais (PATCH parcial)
});

export const itemIdParamSchema = z.object({
  id: z.string({ error: 'ID é obrigatório' }),
});

export const listItemsQuerySchema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
  // ... filtros específicos do domínio
});

export { formatZodError };
```

### 4. `service.js`: usar a factory + extensões

```js
import { createDomainService } from '../factory.js';
import { mapPageToItem, mapItemToNotionProperties } from './mappers.js';

function buildFilters({ status, search } = {}) {
  const filters = [];
  if (status && status !== 'all') {
    filters.push({ property: 'Status', select: { equals: status } });
  }
  if (search?.trim()) {
    filters.push({ property: 'Name', title: { contains: search.trim() } });
  }
  return filters;
}

export const { list, getById, fetchAll, create, update, remove, getOptions } = createDomainService({
  domainName: 'itens',
  label: 'Item',
  mapPage: mapPageToItem,
  mapProperties: mapItemToNotionProperties,
  buildFilters,
  sort: [{ property: 'Name', direction: 'ascending' }],
  // Campo de título no objeto do app (padrão: 'name'). Books usa 'title'.
  titleField: 'name',
});

// Extensões domain-specific (opcional)
export async function customFunction(pageId) {
  // ...
}
```

### 5. `controller.js`: usar a factory + handlers extras

```js
import { createDomainController } from '../factory.js';
import * as itemService from './service.js';
import {
  createItemSchema,
  updateItemSchema,
  itemIdParamSchema,
  listItemsQuerySchema,
} from './schema.js';

const base = createDomainController(itemService, {
  createSchema: createItemSchema,
  updateSchema: updateItemSchema,
  idParamSchema: itemIdParamSchema,
  listQuerySchema: listItemsQuerySchema,
});

export const { list, getAll, getById, create, update, remove, getOptions } = base;

// Handlers domain-specific (opcional)
export async function customHandler(req, res) {
  // ...
}
```

### 6. `routes.js`: usar a factory + rotas extras

```js
import { createDomainRoutes } from '../factory.js';
import * as controller from './controller.js';

const router = createDomainRoutes(controller);

// Rotas domain-specific (opcional)
// router.get('/custom', controller.customHandler);

export default router;
```

### 7. Registrar no `server.js`

```js
const itensDomain = getClient('itens');
if (itensDomain) {
  const itensRouter = (await import('./lib/domains/itens/routes.js')).default;
  app.use('/api/itens', itensRouter);
  console.log('🔗 Rotas [/api/itens] registradas');
}
```

### 8. Adicionar ao `lib/domains/index.js`

```js
const domains = [
  // ...existing
  {
    name: 'itens',
    requiredEnvVars: ['NOTION_ITENS_API_KEY', 'NOTION_ITENS_DATABASE_ID'],
  },
];
```

### 9. Configurar `.env`

```env
NOTION_ITENS_API_KEY=secret_...
NOTION_ITENS_DATABASE_ID=...
```

### 10. Adicionar variáveis no Vercel

No painel da Vercel → Settings → Environment Variables, adicionar `NOTION_ITENS_API_KEY` e `NOTION_ITENS_DATABASE_ID`.

## Convenções

- **`delete`** é palavra reservada em JS: usar `remove` em toda a cadeia (service → controller → routes)
- **Sem try/catch nos controllers**: Express 5 captura promises rejeitadas e repassa ao `errorHandler`
- **Chaves de cache** usam prefixo de domínio: `{domain}:list_*`, `{domain}:all`, `{domain}:getOptions`; domínios multi-recurso incluem o recurso: `{domain}:{resource}:*`
- **Rate limit** é por domínio (cada API key = 1 bucket)
- **Soft delete**: Notion não tem hard delete; `archived: true` arquiva a página
- **Validação** acontece no controller com Zod, antes de chamar o service
- **Erros** são mapeados via `mapNotionError` no service, nunca no controller
