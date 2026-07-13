# Plano de Refatoração — backend__final

> Total: ~67 oportunidades identificadas em 14 categorias.

---

## 🔴 Alta Prioridade

### 1. `express.static(__dirname)` expõe todo o projeto

**Arquivo:** `server.js:59`

```js
app.use(express.static(__dirname));
```

Isso serve o diretório raiz como arquivo estático, expondo `.env`, `package.json`, `node_modules/` e outros arquivos sensíveis.

**Solução:** servir apenas `public/` ou `dist/`, ou remover se não for necessário.

---

### 2. `lastSearchParams` — estado mutável no módulo

**Arquivo:** `books/service.js:13`

```js
let lastSearchParams = {};
```

Variável global no módulo que persiste entre requisições. Em ambiente serverless (Vercel) a instância do módulo é reutilizada, causando contaminação entre chamadas concorrentes.

**Solução:** remover o estado mutável e invalidar cache por TTL apenas.

---

### 3. Nenhuma autenticação nas rotas de escrita

**Arquivo:** `server.js` (em todo o projeto)

O README menciona autenticação via header `X-User-Id`, mas não há middleware de autenticação implementado. Qualquer requisição pode criar/editar/deletar registros.

**Solução:** implementar middleware de autenticação e aplicar às rotas `POST`, `PATCH`, `DELETE`.

---

### 4. Duplicação massiva entre dominios books e entertainment

Os services, controllers, schemas e mappers dos dois domínios são cópias com pequenas variações (~70% do código).

**Tabela de duplicações:**

| Item | books | entertainment |
|------|-------|---------------|
| `buildCacheKey` | `service.js:6-11` | `service.js:6-8` |
| `formatZodError` | `schema.js:86-96` | `schema.js:74-83` |
| `getOptions` | `service.js:309-347` | `service.js:205-235` |
| `fetchAll*` (paginação) | `service.js:120-160` | `service.js:97-134` |
| `delete*` | `service.js:217-234` | `service.js:186-202` |
| `create*` | `service.js:163-189` | `service.js:137-160` |
| `update*` | `service.js:192-214` | `service.js:163-183` |
| Limpeza de campos vazios | `mappers.js:42-50` | `mappers.js:42-50` |
| Schemas de ID param | `schema.js:66-68` | `schema.js:59-61` |
| Schemas de list query | `schema.js:71-77` | `schema.js:64-71` |

**Solução:** extrair utilitários compartilhados para `lib/utils.js` (ver seção de extração abaixo).

---

### 5. `errorHandler` e classes de erro nunca usados

**Arquivo:** `lib/errors.js`

Classes definidas: `NotFoundError`, `ValidationError`, `NotionError`, `AuthenticationError`, `ForbiddenError` + função `errorHandler`.

Nenhuma dessas classes é instanciada em lugar nenhum. O `errorHandler` exportado nunca é importado — o `server.js` define sua própria versão inline.

**Solução:** usar as classes nos services e registrar o `errorHandler` no Express.

---

## 🟡 Média Prioridade

### 6. `formatZodError` duplicado com comportamentos diferentes

**Arquivos:** `books/schema.js:86-96` vs `entertainment/schema.js:74-83`

- Books inclui `firstError?.message` na resposta
- Entertainment usa `"Dados inválidos"` genérico

**Solução:** extrair para `lib/utils.js` com comportamento unificado.

---

### 7. `registerDomains()` e `getActiveDomains()` — dead code

**Arquivo:** `lib/domains/index.js:40-66`

Funções exportadas mas nunca chamadas. O `server.js` registra rotas manualmente.

**Solução:** remover ou usar de fato no `server.js`.

---

### 8. Controllers de conteúdo sem rotas

**Arquivo:** `books/controller.js:148-213`

`appendPageContent`, `updatePageContent` e `parseContentToBlocks` são exportados mas não têm rotas mapeadas em `books/routes.js`.

**Solução:** remover ou criar as rotas correspondentes.

---

### 9. Debug logging em produção

**Arquivo:** `entertainment/controller.js:59,79-80`

```js
console.log('Validation error:', validation.error.errors)
console.log('Validation error:', JSON.stringify(bodyValidation.error, null, 2))
```

Loga dados de validação no console mesmo em produção.

**Solução:** remover ou tornar condicional (`if (NODE_ENV === 'development')`).

---

### 10. Pagination defaults inconsistentes

| Domínio | Default pageSize | Local |
|---------|-----------------|-------|
| books | 20 | `books/service.js:44` |
| entertainment | 100 | `entertainment/service.js:24` |

**Solução:** unificar para o mesmo valor (ex: 24 ou 50).

---

### 11. Entertainment sem sort

**Arquivo:** `entertainment/service.js`

Books tem sort por nome (ascendente), entertainment não tem nenhum sort. Isso faz a ordenação dos resultados ser imprevisível.

**Solução:** adicionar `sorts: [{ property: "Name", direction: "ascending" }]`.

---

### 12. `updateEntertainment` sem validação de properties vazias

**Arquivo:** `entertainment/service.js:170-171`

Books valida `Object.keys(properties).length === 0` e lança erro. Entertainment chama a API mesmo sem alterações.

**Solução:** adicionar a mesma validação.

---

### 13. Importação de roteadores no server.js — dois estilos

**Arquivo:** `server.js:95-112`

- Books: estilo inline `(await import(...)).default`
- Entertainment: estilo verbose em 2 linhas
- Users: com fallback `||`

**Solução:** unificar o padrão.

---

### 14. Cache sem namespacing consistente

O cache (`lib/client.js`) usa chaves com estilos diferentes:
- `listBooks_param1_val1` (underscore)
- `books:getOptions` (colon)
- `fetchAllBooks` (sem prefixo)
- `users_list_first_100` (prefixo diferente)

**Solução:** adotar um padrão único (ex: `{dominio}:{metodo}:{params}`).

---

## 🟢 Baixa Prioridade

### 15. Aspas inconsistentes

| Arquivos | Aspas |
|----------|-------|
| `lib/domains/books/*` | Duplas `"` |
| `lib/domains/entertainment/*` | Simples `'` |
| `server.js` | Duplas `"` |
| `lib/client.js`, `lib/errors.js`, `lib/domains/index.js`, `shared/users.js` | Simples `'` |

O `AGENTS.md` especifica aspas duplas.

**Solução:** unificar para aspas duplas.

---

### 16. Valores hardcoded

| Item | Valor | Local |
|------|-------|-------|
| CORS origins | 6 URLs fixas | `server.js:26-34` |
| Request limit | `"10mb"` | `server.js:57-58` |
| Versão da API | `"1.0.0"` | `server.js:68` |
| TTL do cache | 300s | `lib/client.js:6` |
| Page size do fetchAll | 100 | `books/service.js:140`, `entertainment/service.js:116` |

**Solução:** mover para variáveis de ambiente ou constantes centralizadas.

---

### 17. `formatZodError` — extrair para utilitário compartilhado

Duplicado em ambos os schemas com comportamentos diferentes.

**Solução:** criar `lib/utils.js` com:

```js
export function formatZodError(error) {
  const firstError = error.errors?.[0]
  return {
    error: 'Validation Error',
    message: firstError?.message || 'Dados inválidos',
    details: error.errors?.map(e => ({
      path: e.path.join('.'),
      message: e.message
    }))
  }
}
```

---

### 18. `buildCacheKey` — extrair para utilitário compartilhado

Duplicado identicamente em ambos os services.

**Solução:**

```js
export function buildCacheKey(prefix, options) {
  return Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}_${v}`)
    .join('_')
}
```

---

### 19. `asyncHandler` — extrair wrapper de try/catch

O padrão `try { ... } catch { res.status(500)... }` se repete ~16 vezes nos controllers.

**Solução:**

```js
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next)
```

---

### 20. `withDomain` — extrair guard de domínio

O bloco `const domain = getClient('xxx'); if (!domain) throw...` se repete em ~14 funções.

**Solução:**

```js
export function withDomain(domainName) {
  const domain = getClient(domainName)
  if (!domain) throw new Error(`Domínio ${domainName} não configurado no .env`)
  return domain
}
```

---

### 21. `fetchAllPages` — extrair paginação genérica

O loop `while(hasMore)` com page_size 100 se repete identicamente.

**Solução:**

```js
export async function fetchAllPages(domainName, mapperFn) {
  const domain = withDomain(domainName)
  const { client: notion } = domain
  const allItems = []
  let hasMore = true
  let startCursor

  while (hasMore) {
    const response = await notion.databases.query({
      database_id: domain.databaseId,
      page_size: 100,
      ...(startCursor && { start_cursor: startCursor }),
    })
    response.results.forEach(page => {
      const item = mapperFn(page)
      if (item.name !== 'Sem título') allItems.push(item)
    })
    hasMore = response.has_more
    startCursor = response.next_cursor
  }

  return allItems
}
```

---

### 22. `getOptions` — extrair para função genérica

**Solução:**

```js
export async function getDatabaseOptions(domainName) {
  const domain = withDomain(domainName)
  const { client: notion } = domain
  const cacheKey = `${domainName}:getOptions`
  const cached = getCache().get(cacheKey)
  if (cached) return cached

  const database = await notion.databases.retrieve({ database_id: domain.databaseId })
  const options = {}
  for (const [key, prop] of Object.entries(database.properties || {})) {
    if (prop.type === 'select' && prop.select?.options)
      options[key] = prop.select.options.map(o => o.name)
    else if (prop.type === 'multi_select' && prop.multi_select?.options)
      options[key] = prop.multi_select.options.map(o => o.name)
    else if (prop.type === 'status' && prop.status?.options)
      options[key] = prop.status.options.map(o => o.name)
  }
  getCache().set(cacheKey, options)
  return options
}
```

---

### 23. `safeClone` — ineficiente e desnecessário

**Arquivo:** `books/mappers.js:2-13`

Usa `JSON.parse(JSON.stringify())` que perde tipos especiais (Date, undefined, funções, NaN).

**Solução:** usar spread operator ou `structuredClone()` (Node 17+).

---

### 24. Nomes de propriedades do Notion hardcoded

**Arquivos:** `books/mappers.js`, `entertainment/mappers.js`

~20 nomes de propriedades Notion hardcoded (ex: `"Studios/Streaming"`, `"Genres/Tags"`, `"Episodes seen"`).

**Solução:** centralizar em constantes (`lib/constants.js`).

---

### 25. `getBookStats()` — função muito longa

**Arquivo:** `books/service.js:350-433` — 83 linhas.

Agrega dados, extrai rating, ordena top entries, computa páginas por ano, constrói estrutura vazia.

**Solução:** extrair para `lib/domains/books/stats.js`.

---

### 26. `createContentSchema` e `contentQuerySchema` — subutilizados

**Arquivo:** `books/schema.js:56-83`

Schemas de conteúdo criados mas nunca usados (rotas de conteúdo são dead code).

**Solução:** remover junto com os controllers de conteúdo.

---

### 27. Nenhum logger estruturado

Todo log usa `console.log`/`console.error`. Não há níveis (info, warn, error, debug) nem formato consistente.

**Solução:** adicionar logger (ex: `pino` ou `winston`) ou wrapper simples com níveis.

---

### 28. `.env.example` define `CORS_ORIGINS` mas o código não usa

**Arquivo:** `.env.example:10` vs `server.js:26-34`

A variável `CORS_ORIGINS` está documentada mas o código lê apenas `FRONTEND_URL`.

**Solução:** usar `CORS_ORIGINS` no lugar das URLs hardcoded.

---

## Quadro Resumo

| Prioridade | Oportunidades | Esforço estimado |
|------------|---------------|------------------|
| 🔴 Alta | 5 | 2-3 dias |
| 🟡 Média | 9 | 3-4 dias |
| 🟢 Baixa | 14 | 2-3 dias |
| **Total** | **28** | **7-10 dias** |

### Ordem sugerida de implementação

1. 🔴 Segurança: `express.static`, autenticação, debug logging
2. 🔴 Extrair `lib/utils.js` com `buildCacheKey`, `formatZodError`, `asyncHandler`, `withDomain`
3. 🔴 Remover estado mutável (`lastSearchParams`)
4. 🟡 Remover dead code: classes de erro, controllers de conteúdo, `registerDomains()`
5. 🟡 Unificar padrões: sort, pageSize, aspas, cache naming
6. 🟢 Extrair `fetchAllPages` e `getDatabaseOptions` genéricos
7. 🟢 Extrair `getBookStats()` para módulo separado
8. 🟢 Adicionar logger estruturado e centralizar constantes
