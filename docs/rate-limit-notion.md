# Rate Limit e Retry — API Notion

## Objetivo

Evitar que as chamadas à API do Notion atinjam o limite de **~3 requests por segundo por integração**
(e resposta `429 rate_limited`) e manter a API resiliente a falhas transitórias. A solução combina
dois mecanismos complementares:

1. **Retry** — re-tentar chamadas que falharam com 429/5xx usando backoff exponencial.
2. **Rate limiting proativo** — espaçar as requisições para respeitar o limite do Notion **antes** de receber um 429.

## Contexto: como o Notion limita requests

- O Notion limita a **3 requests/segundo por integração**. Cada API key representa uma integração.
- Quando o limite é excedido, a API responde `429` com o header `Retry-After`.
- No `.env` deste projeto, `NOTION_BOOKS_API_KEY` e `NOTION_ENTERTAINMENT_API_KEY` são **integrações
  diferentes** — por isso o rate limiter é chaveado **por domínio**.

## Parte 1 — Retry via SDK (`lib/client.js`)

O SDK `@notionhq/client` (v4.0.2) já possui retry automático configurável:

| Opção                 | Default | Configurado aqui |
| --------------------- | ------- | ---------------- |
| `maxRetries`          | 2       | **4**            |
| `initialRetryDelayMs` | 1000    | **500**          |
| `maxRetryDelayMs`     | 60000   | **30000**        |

Comportamento do SDK:

- Retenta `429 rate_limited` em **todos** os métodos.
- Retenta `500 internal_server_error` e `503 service_unavailable` **apenas** em métodos idempotentes (GET/DELETE).
- Usa backoff exponencial entre as tentativas.

Configuração aplicada em `lib/client.js`:

```js
client: new Client({
  auth: apiKey,
  retry: {
    maxRetries: 4,
    initialRetryDelayMs: 500,
    maxRetryDelayMs: 30000,
  },
}),
```

**Limitação do retry:** o SDK só age _depois_ de receber o 429. Um pico de requests concorrentes
ainda atinge o Notion de uma vez — 3 passam, os demais falham e dependem do retry. O rate limiter
(Parte 2) resolve exatamente esse pico, espaçando as chamadas proativamente.

## Parte 2 — Rate limiting com token bucket (`lib/rateLimiter.js`)

### Conceito

Um **token bucket** controla quantas chamadas podem ocorrer por segundo. Cada chamada ao Notion
"consome" um token; os tokens são repostos continuamente no tempo. Se não há token disponível,
a chamada entra numa fila e aguarda o próximo token.

### Decisões de design

| Decisão             | Valor                                               | Motivo                                                                                   |
| ------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Chave do bucket     | **Por domínio** (`books`, `entertainment`, `users`) | Cada domínio usa uma integração (API key) distinta; o limite de 3 req/s é por integração |
| Capacidade / refill | **3 tokens / 3 por segundo**                        | Limite **estrito**: no máximo 3 req/s sustentados, sem tolerância extra de rajada        |
| Mecanismo           | Fila FIFO + `setTimeout`                            | Chamadas excedentes aguardam o refill em vez de falharem                                 |

### Implementação (`lib/rateLimiter.js`)

```js
// Mapa de buckets: cada domínio (books, entertainment, users) tem o seu.
const buckets = new Map();

// Cria um novo bucket de tokens.
// - maxTokens: capacidade máxima de tokens (rajada permitida)
// - refillPerSec: tokens repostos por segundo (taxa sustentada)
function createBucket(maxTokens, refillPerSec) {
  return {
    tokens: maxTokens,
    maxTokens,
    refillPerSec,
    last: Date.now(),
    queue: [], // fila de chamadas aguardando token
  };
}

// Processa a fila do bucket liberando chamadas conforme houver tokens.
function pump(bucket) {
  const now = Date.now();
  const elapsed = (now - bucket.last) / 1000;

  // Reabastece tokens proporcionalmente ao tempo decorrido, sem exceder o máximo
  bucket.tokens = Math.min(bucket.maxTokens, bucket.tokens + elapsed * bucket.refillPerSec);
  bucket.last = now;

  // Executa chamadas enquanto houver token disponível
  while (bucket.tokens >= 1 && bucket.queue.length > 0) {
    const { fn, resolve, reject } = bucket.queue.shift();
    bucket.tokens -= 1;
    fn().then(resolve, reject);
  }

  // Se ainda há chamadas na fila, agenda o próximo pump no tempo necessário
  // para repor o token que falta (1 token / taxa = intervalo entre chamadas)
  if (bucket.queue.length > 0) {
    const waitMs = Math.max(0, ((1 - bucket.tokens) / bucket.refillPerSec) * 1000);
    setTimeout(() => pump(bucket), waitMs);
  }
}

// Enfileira uma chamada ao Notion respeitando o limite de 3 req/s do domínio.
export function withRateLimit(domain, fn) {
  return new Promise((resolve, reject) => {
    if (!buckets.has(domain)) buckets.set(domain, createBucket(3, 3));
    const bucket = buckets.get(domain);
    bucket.queue.push({ fn, resolve, reject });
    pump(bucket);
  });
}
```

### Como funciona na prática

1. Primeira chamada ao domínio `books` → cria o bucket com 3 tokens.
2. Até 3 chamadas executam **imediatamente**.
3. Chamadas além disso entram na fila e são liberadas a cada ~333 ms (refill de 3 tokens/s → 1 token a cada 333 ms), mantendo a média de 3 req/s.
4. Quando a fila esvazia, o `pump` não agenda mais `setTimeout`.

## Integração (`lib/client.js`)

O `client.js` expõe o helper `limitedClientCall`, usado pelos services para embrulhar qualquer chamada ao Notion:

```js
// Embrulha uma chamada ao Notion com o rate limiter do domínio.
// O limiter espaça as chamadas para respeitar o limite de 3 req/s do Notion.
function limitedClientCall(domain, fn) {
  return withRateLimit(domain, fn);
}

export { getClient, getUserClient, clearCache, getCache, limitedClientCall };
```

## Pontos de aplicação (call sites envolvidos)

Todos os 19 call sites das chamadas ao Notion foram envolvidos com `limitedClientCall`:

### `lib/domains/books/service.js` (10)

| Função                     | Chamada envolvida               |
| -------------------------- | ------------------------------- |
| `listBooks`                | `notion.databases.query`        |
| `fetchBookById`            | `notion.pages.retrieve`         |
| `fetchAllBooks` (loop)     | `notion.databases.query`        |
| `createBook`               | `notion.pages.create`           |
| `updateBook`               | `notion.pages.update`           |
| `deleteBook`               | `notion.pages.update` (archive) |
| `appendPageContent`        | `notion.blocks.children.append` |
| `updatePageContent` (loop) | `notion.blocks.children.list`   |
| `updatePageContent` (loop) | `notion.blocks.delete`          |
| `getOptions`               | `notion.databases.retrieve`     |

### `lib/domains/entertainment/service.js` (7)

| Função                         | Chamada envolvida               |
| ------------------------------ | ------------------------------- |
| `listEntertainment`            | `notion.databases.query`        |
| `fetchEntertainmentById`       | `notion.pages.retrieve`         |
| `fetchAllEntertainment` (loop) | `notion.databases.query`        |
| `createEntertainment`          | `notion.pages.create`           |
| `updateEntertainment`          | `notion.pages.update`           |
| `deleteEntertainment`          | `notion.pages.update` (archive) |
| `getOptions`                   | `notion.databases.retrieve`     |

### `lib/domains/shared/users.js` (2)

| Função               | Chamada envolvida       |
| -------------------- | ----------------------- |
| `GET /api/users`     | `notion.users.list`     |
| `GET /api/users/:id` | `notion.users.retrieve` |

### Exemplo (books/service.js)

```js
// Passa a consulta pelo rate limiter para respeitar o limite de 3 req/s do Notion
const response = await limitedClientCall('books', () => notion.databases.query(queryOptions));
```

### Domínio dos usuários (users.js)

`users` não tem integração própria — usa o client de `books` (fallback: `entertainment`).
O helper `getUsersDomain()` replica essa ordem para escolher o mesmo bucket do rate limiter:

```js
function getUsersDomain() {
  if (getClient('books')) return 'books';
  if (getClient('entertainment')) return 'entertainment';
  return null;
}
```

## Tradeoffs e limitações conhecidas

1. **Latência em operações pesadas** — loops longos (`fetchAllBooks` paginando, `updatePageContent`
   deletando blocos) ficam espaçados: um DB com 100 páginas leva ~33 s para paginar por completo.
   É consequência direta do limite de 3 req/s do Notion.
2. **Cache em memória + serverless** — os buckets vivem em memória do processo. No Vercel, cada
   cold start reinicia os buckets e o cache; o espaçamento só é efetivo dentro de um mesmo
   warm instance. Para comportamento global seria necessário um rate limiter externo (ex: Redis/Upstash).
3. **Erro do próprio limiter** — se `withRateLimit` for chamado com uma `fn` que lança
   sincronamente, a Promise rejeita e o erro segue o fluxo normal de erro da aplicação.

## Arquivos alterados

- `lib/rateLimiter.js` — novo: token bucket por domínio (3 req/s estrito).
- `lib/client.js` — retry do SDK configurado + helper `limitedClientCall`.
- `lib/domains/books/service.js` — 10 call sites envolvidos.
- `lib/domains/entertainment/service.js` — 7 call sites envolvidos.
- `lib/domains/shared/users.js` — 2 call sites envolvidos + `getUsersDomain()`.
