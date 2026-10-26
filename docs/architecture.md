# Guia de Arquitetura

Visão geral da arquitetura do projeto, padrões usados e como estender com novos domínios.

## Visão Geral

```
server.js                         ← Entry point, middlewares, registro dinâmico de rotas
lib/
├── client.js                     ← Singleton Notion por domínio + cache + rate limit call
├── rateLimiter.js                ← Token bucket por domínio (3 req/s)
├── errors.js                     ← Hierarquia de erros + error_handler Express
└── domains/
    ├── factory.js                ← Factory genérica: service + controller + routes
    ├── index.js                  ← Registro de domínios + get_domains_info()
    ├── shared/
    │   ├── validation.js         ← format_zod_error (centralizado)
    ├── books/                    ← Domínio de livros
    │   ├── service.js            ← create_domain_service + extensões
    │   ├── controller.js         ← create_domain_controller + get_stats
    │   ├── routes.js             ← create_domain_routes + /stats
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
        ├── service.js            ← create_domain_service por recurso + get_cartao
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

| Factory                    | Gera                                                                          |
| -------------------------- | ----------------------------------------------------------------------------- |
| `create_domain_service`    | `list`, `get_by_id`, `fetch_all`, `create`, `update`, `remove`, `get_options` |
| `create_domain_controller` | 7 handlers Express com validação Zod                                          |
| `create_domain_routes`     | 7 rotas REST padrão                                                           |

> Os identificadores próprios do projeto são `snake_case` — inclusive os nomes das factories e das opções de config.

### Configuração do Service

```js
create_domain_service({
  domain_name: 'books', // Chave do domínio (lê NOTION_BOOKS_* do .env)
  label: 'Livro', // Nome legível para mensagens de erro
  map_page: map_page_to_book, // Mapper Notion → objeto do app
  map_properties: map_book_to_notion_properties, // Mapper app → propriedades Notion
  build_filters, // Função que gera filtros Notion a partir dos params
  default_page_size: 20, // PageSize padrão (máx: 100)
  sort: [{ property: 'Name', direction: 'ascending' }],
});
```

Opções extras usadas por domínios **multi-recurso** (finances):

- `resource`: entra no prefixo das chaves de cache (`finances:expenses:all`, `finances:accounts:all`) para recursos do mesmo domínio não colidirem
- `get_database_id` (async): resolve o database do recurso em vez de usar o `databaseId` da env. Finances usa a descoberta de child databases
- `read_only` (em `create_domain_routes`): não registra `POST`/`PATCH`/`DELETE` (em finances, **apenas** Accounts — Categories tem escrita)

### Configuração do Controller

```js
create_domain_controller(service, {
  create_schema: create_book_schema, // Zod schema para POST body
  update_schema: update_book_schema, // Zod schema para PATCH body
  id_param_schema: book_id_param_schema, // Zod schema para :id param
  list_query_schema: list_books_query_schema, // Zod schema para query string
});
```

### Rotas geradas automaticamente

| Método | Path       | Handler       | Descrição             |
| ------ | ---------- | ------------- | --------------------- |
| GET    | `/`        | `list`        | Lista com paginação   |
| GET    | `/all`     | `get_all`     | Todos os registros    |
| GET    | `/options` | `get_options` | Opções do schema      |
| GET    | `/:id`     | `get_by_id`   | Busca por ID          |
| POST   | `/`        | `create`      | Cria registro (201)   |
| PATCH  | `/:id`     | `update`      | Atualiza registro     |
| DELETE | `/:id`     | `remove`      | Arquiva (soft delete) |

> **Importante:** rotas fixas (`/all`, `/options`, `extra_get_routes`) são registradas **antes** de `/:id` para evitar conflito de roteamento, e os `write_middlewares` (ex.: `require_auth`) entram já no registro.

## Cache

### Estratégia

- **Backend:** `node-cache` com TTL de 300s (5 min)
- **Chaves:** prefixo de domínio (`books:list_*`, `books:all`, `books:get_options`). Em domínios multi-recurso (finances) o prefixo leva o recurso: `finances:expenses:*`, `finances:accounts:*`, além do mapa de discovery `finances:databases`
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

`map_notion_error(error, resource)` converte erros da API Notion para as classes acima:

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
Service throw map_notion_error(error)
  → Express 5 captura a rejeição (sem try/catch no controller)
    → error_handler(err, req, res, next)
      → Resposta JSON: { error, message, code }
      → A stack vai só para o log do servidor (console.error), nunca na resposta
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
export function map_page_to_item(page) {
  const p = page.properties;
  return {
    id: page.id,
    name: p.Name?.title?.[0]?.plain_text || 'Sem título',
    // ... mapear propriedades do Notion
  };
}

export function map_item_to_notion_properties(data) {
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
import { format_zod_error } from '../shared/validation.js';

export const create_item_schema = z.object({
  name: z.string({ error: 'Nome é obrigatório' }),
  // ... campos obrigatórios
});

export const update_item_schema = z.object({
  name: z.string().optional(),
  // ... todos opcionais (PATCH parcial)
});

export const item_id_param_schema = z.object({
  id: z.string({ error: 'ID é obrigatório' }),
});

export const list_items_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
  // ... filtros específicos do domínio
});

export { format_zod_error };
```

### 4. `service.js`: usar a factory + extensões

```js
import { create_domain_service } from '../factory.js';
import { map_page_to_item, map_item_to_notion_properties } from './mappers.js';

function build_filters({ status, search } = {}) {
  const filters = [];
  if (status && status !== 'all') {
    filters.push({ property: 'Status', select: { equals: status } });
  }
  if (search?.trim()) {
    filters.push({ property: 'Name', title: { contains: search.trim() } });
  }
  return filters;
}

export const { list, get_by_id, fetch_all, create, update, remove, get_options } =
  create_domain_service({
    domain_name: 'itens',
    label: 'Item',
    map_page: map_page_to_item,
    map_properties: map_item_to_notion_properties,
    build_filters,
    sort: [{ property: 'Name', direction: 'ascending' }],
    // Campo de título no objeto do app (padrão: 'name'). Books usa 'title'.
    title_field: 'name',
  });

// Extensões domain-specific (opcional)
export async function custom_function(page_id) {
  // ...
}
```

### 5. `controller.js`: usar a factory + handlers extras

```js
import { create_domain_controller } from '../factory.js';
import * as item_service from './service.js';
import {
  create_item_schema,
  update_item_schema,
  item_id_param_schema,
  list_items_query_schema,
} from './schema.js';

const base = create_domain_controller(item_service, {
  create_schema: create_item_schema,
  update_schema: update_item_schema,
  id_param_schema: item_id_param_schema,
  list_query_schema: list_items_query_schema,
});

export const { list, get_all, get_by_id, create, update, remove, get_options } = base;

// Handlers domain-specific (opcional)
export async function custom_handler(req, res) {
  // ...
}
```

### 6. `routes.js`: usar a factory + rotas extras

```js
import { create_domain_routes } from '../factory.js';
import * as controller from './controller.js';

const router = create_domain_routes(controller);

// Rotas domain-specific (opcional)
// router.get('/custom', controller.custom_handler);

export default router;
```

### 7. Registrar no `server.js`

```js
const itens_domain = get_client('itens');
if (itens_domain) {
  const itens_router = (await import('./lib/domains/itens/routes.js')).default;
  app.use('/api/itens', itens_router);
  console.log('🔗 Rotas [/api/itens] registradas');
}
```

### 8. Adicionar ao `lib/domains/index.js`

```js
const domains = [
  // ...existing
  {
    name: 'itens',
    required_env_vars: ['NOTION_ITENS_API_KEY', 'NOTION_ITENS_DATABASE_ID'],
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
- **Sem try/catch nos controllers**: Express 5 captura promises rejeitadas e repassa ao `error_handler`
- **Chaves de cache** usam prefixo de domínio: `{domain}:list_*`, `{domain}:all`, `{domain}:get_options`; domínios multi-recurso incluem o recurso: `{domain}:{resource}:*`
- **Rate limit** é por domínio (cada API key = 1 bucket)
- **Soft delete**: Notion não tem hard delete; `archived: true` arquiva a página
- **Validação** acontece no controller com Zod, antes de chamar o service
- **Erros** são mapeados via `map_notion_error` no service, nunca no controller
