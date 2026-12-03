# Camada de domínios (`lib/domains`)

Organização do código por domínio de negócio. Cada subpasta segue o padrão
**Router → Controller → Service → Mapper**, com validação Zod no controller e
Notion como CMS por trás. Esta raiz traz o registro de domínios e a factory que
gera as 3 camadas do CRUD.

## Arquivos desta pasta

| Arquivo      | O que faz                                                                        | Exports                                                                     |
| ------------ | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `index.js`   | Registro central dos domínios + env vars obrigatórias de cada um                 | `get_domains_info()`                                                        |
| `factory.js` | Fábrica das 3 camadas (service/controller/routes) a partir de config declarativa | `create_domain_service`, `create_domain_controller`, `create_domain_routes` |
| `doc.md`     | Este mapa geral.                                                                 | —                                                                           |

### `index.js`

Declara a lista pública de domínios (`books`, `entertainment`, `finances`) e as
env vars que precisam existir no `.env` para cada um estar ativo. O domínio `auth`
fica fora do registro de propósito: não aparece na raiz nem no 404.

- `is_domain_active(domain)` — checa se **todas** as env vars do domínio estão preenchidas
- `get_domains_info()` — devolve `[{ name, active, base_path, subdomains }]`, com as
  sub-rotas e filtros de exemplo de cada domínio; usado pelo `server.js` para o
  índice da API, para registrar rotas e para o `404` informar rotas disponíveis
  (`base_path`, que antes saía `undefined`)

Obs.: o registro efetivo das rotas acontece no `server.js`, que só monta o router
do domínio se o cliente Notion dele existir (env válida).

### `factory.js`

Elimina duplicação: os domínios CRUD declaram configuração e recebem as 3 camadas prontas.

1. **`create_domain_service(config)`** — CRUD completo no Notion:
   `list` (filtros + paginação + cache), `get_by_id`, `fetch_all` (paginação completa),
   `create`, `update`, `remove` (arquiva), `get_options`, `get_domain`.
   - Chave de cache por recurso (`books:all`, `finances:expenses:list_...`) — não colide
     em domínio multi-database
   - Toda mutação chama `clearCache(domain)`
   - Toda chamada ao Notion passa por `limitedClientCall` (3 req/s)
   - `build_filters` pode ser `async` (domínio pode consultar o schema antes)
   - `get_database_id` opcional: resolve o database por recurso (finances)
2. **`create_domain_controller(service, schemas)`** — 7 handlers Express:
   `list`, `get_all`, `get_by_id`, `create`, `update`, `remove`, `get_options`,
   com `safeParse` Zod em cada um. Sem `try/catch`: o Express 5 manda rejeições
   para o `errorHandler` global.
3. **`create_domain_routes(controller, options)`** — 7 rotas REST padrão:
   - `extra_get_routes` registra rotas GET fixas **antes** de `/:id` (senão o path
     cai no parâmetro `:id` — gotcha do Express)
   - `write_middlewares` aplica autenticação a `POST /`, `PATCH /:id`, `DELETE /:id`
     **na criação**; registrar `router.post(...)` depois da factory não funciona
   - `read_only: true` omite escritas (accounts/categories)

## Domínios

| Domínio         | Rota base            | Documentação                                 |
| --------------- | -------------------- | -------------------------------------------- |
| `books`         | `/api/books`         | [books/doc.md](books/doc.md)                 |
| `entertainment` | `/api/entertainment` | [entertainment/doc.md](entertainment/doc.md) |
| `finances`      | `/api/finances`      | [finances/doc.md](finances/doc.md)           |
| `auth`          | `/api/auth`          | [auth/doc.md](auth/doc.md)                   |
| `shared`        | (sem rota)           | [shared/doc.md](shared/doc.md)               |
