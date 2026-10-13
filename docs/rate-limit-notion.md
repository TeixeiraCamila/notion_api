# Rate Limit e Retry: API Notion

## Objetivo

Evitar que as chamadas à API do Notion atinjam o limite de **~3 requests por segundo por integração**
(e resposta `429 rate_limited`) e manter a API resiliente a falhas transitórias. A solução combina
dois mecanismos complementares:

1. **Retry**: re-tentar chamadas que falharam com 429/5xx usando backoff exponencial.
2. **Rate limiting proativo**: espaçar as requisições para respeitar o limite do Notion **antes** de receber um 429.

## Contexto: como o Notion limita requests

- O Notion limita a **3 requests/segundo por integração**. Cada API key representa uma integração.
- Quando o limite é excedido, a API responde `429` com o header `Retry-After`.
- No `.env` deste projeto, `NOTION_BOOKS_API_KEY` e `NOTION_ENTERTAINMENT_API_KEY` são **integrações
  diferentes**: por isso o rate limiter é chaveado **por domínio**.

## Parte 1: Retry via SDK (`lib/client.js`)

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
ainda atinge o Notion de uma vez: 3 passam, os demais falham e dependem do retry. O rate limiter
(Parte 2) resolve exatamente esse pico, espaçando as chamadas proativamente.

## Parte 2: Rate limiting com token bucket (`lib/rateLimiter.js`)

### Conceito

Um **token bucket** controla quantas chamadas podem ocorrer por segundo. Cada chamada ao Notion
"consome" um token; os tokens são repostos continuamente no tempo. Se não há token disponível,
a chamada entra numa fila e aguarda o próximo token.

### Decisões de design

| Decisão             | Valor                                                  | Motivo                                                                                   |
| ------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Chave do bucket     | **Por domínio** (`books`, `entertainment`, `finances`) | Cada domínio usa uma integração (API key) distinta; o limite de 3 req/s é por integração |
| Capacidade / refill | **3 tokens / 3 por segundo**                           | Limite **estrito**: no máximo 3 req/s sustentados, sem tolerância extra de rajada        |
| Mecanismo           | Fila FIFO + `setTimeout`                               | Chamadas excedentes aguardam o refill em vez de falharem                                 |

### Implementação (`lib/rateLimiter.js`)

```js
// Mapa de buckets: cada domínio (books, entertainment) tem o seu. O login de auth
// roda em books|entertainment, porque precisa do mesmo client que lista os usuários.
const buckets = new Map();

// Cria um novo bucket de tokens.
// - max_tokens: capacidade máxima de tokens (rajada permitida)
// - refill_per_sec: tokens repostos por segundo (taxa sustentada)
function create_bucket(max_tokens, refill_per_sec) {
  return {
    tokens: max_tokens,
    max_tokens,
    refill_per_sec,
    last: Date.now(),
    queue: [], // fila de chamadas aguardando token
  };
}

// Processa a fila do bucket liberando chamadas conforme houver tokens.
function pump(bucket) {
  const now = Date.now();
  const elapsed = (now - bucket.last) / 1000;

  // Reabastece tokens proporcionalmente ao tempo decorrido, sem exceder o máximo
  bucket.tokens = Math.min(bucket.max_tokens, bucket.tokens + elapsed * bucket.refill_per_sec);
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
    const wait_ms = Math.max(0, ((1 - bucket.tokens) / bucket.refill_per_sec) * 1000);
    setTimeout(() => pump(bucket), wait_ms);
  }
}

// Enfileira uma chamada ao Notion respeitando o limite de 3 req/s do domínio.
export function with_rate_limit(domain, fn) {
  return new Promise((resolve, reject) => {
    if (!buckets.has(domain)) buckets.set(domain, create_bucket(3, 3));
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

O `client.js` expõe o helper `limited_client_call`, usado pelos services para embrulhar qualquer chamada ao Notion:

```js
// Embrulha uma chamada ao Notion com o rate limiter do domínio.
// O limiter espaça as chamadas para respeitar o limite de 3 req/s do Notion.
function limited_client_call(domain, fn) {
  return with_rate_limit(domain, fn);
}

export { get_client, get_user_client, clear_cache, get_cache, limited_client_call };
```

## Pontos de aplicação (call sites envolvidos)

Os 12 call sites das chamadas ao Notion passam por `limited_client_call`:

### `lib/domains/factory.js` (7)

A factory genérica concentra o CRUD de **books**, **entertainment** e **finances** (cada domínio usa o próprio `domain_name`):

| Função             | Chamada envolvida               |
| ------------------ | ------------------------------- |
| `list`             | `notion.databases.query`        |
| `get_by_id`        | `notion.pages.retrieve`         |
| `fetch_all` (loop) | `notion.databases.query`        |
| `create`           | `notion.pages.create`           |
| `update`           | `notion.pages.update`           |
| `remove`           | `notion.pages.update` (archive) |
| `get_options`      | `notion.databases.retrieve`     |

### `lib/domains/books/service.js` (4)

Extensões específicas de books (blocos de conteúdo), fora da factory:

| Função                       | Chamada envolvida               |
| ---------------------------- | ------------------------------- |
| `append_page_content`        | `notion.blocks.children.append` |
| `update_page_content` (loop) | `notion.blocks.children.list`   |
| `update_page_content` (loop) | `notion.blocks.delete`          |
| `update_page_content`        | `notion.blocks.children.append` |

### `lib/domains/auth/service.js` (1)

| Função                 | Chamada envolvida   |
| ---------------------- | ------------------- |
| `POST /api/auth/login` | `notion.users.list` |

### Exemplo (factory.js)

```js
// Passa a consulta pelo rate limiter para respeitar o limite de 3 req/s do Notion
const response = await limited_client_call(domain_name, () =>
  notion.databases.query(query_options)
);
```

### Domínio do login (auth/service.js)

O login não tem integração própria: usa o client de `books` (fallback: `entertainment`).
O helper `get_users_domain()` replica essa ordem para escolher o mesmo bucket do rate limiter:

```js
function get_users_domain() {
  if (get_client('books')) return 'books';
  return 'entertainment';
}
```

## Tradeoffs e limitações conhecidas

1. **Latência em operações pesadas**: loops longos (`fetch_all` paginando, `update_page_content`
   deletando blocos) ficam espaçados: um DB com 100 páginas leva ~33 s para paginar por completo.
   É consequência direta do limite de 3 req/s do Notion.
2. **Cache em memória + serverless**: os buckets vivem em memória do processo. No Vercel, cada
   cold start reinicia os buckets e o cache; o espaçamento só é efetivo dentro de um mesmo
   warm instance. Para comportamento global seria necessário um rate limiter externo (ex: Redis/Upstash).
3. **Erro do próprio limiter**: se `with_rate_limit` for chamado com uma `fn` que lança
   sincronamente, a Promise rejeita e o erro segue o fluxo normal de erro da aplicação.

## Arquivos alterados

- `lib/rateLimiter.js`: novo: token bucket por domínio (3 req/s estrito).
- `lib/client.js`: retry do SDK configurado + helper `limited_client_call`.
- `lib/domains/factory.js`: 7 call sites envolvidos (CRUD compartilhado).
- `lib/domains/books/service.js`: 4 call sites envolvidos (blocos de conteúdo).
- `lib/domains/auth/service.js`: 1 call site envolvido (`login`) + `get_users_domain()`.
