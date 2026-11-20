# Domínio `entertainment`

Filmes/séries/jogos (database Notion `Entertainment`): CRUD com filtros, troca
de status em rota própria e lista do "finalizado no ano". Montado em `/api/entertainment`.

CRUD completo gerado pela factory + 2 extensões (`PATCH /:id/status`, `/finished-this-year`).

## Arquivos

| Arquivo | O que faz | Exports |
|---|---|---|
| `routes.js` | `/finished-this-year` (antes do CRUD), CRUD via factory e `PATCH /:id/status` | `router` (default) |
| `controller.js` | 7 handlers da factory + 2 específicos | `{ list, get_all, get_by_id, create, update, remove, get_options }`, `update_status`, `get_finished_this_year` |
| `service.js` | Service base (factory) + filtros + status validado + finalizados do ano | `list`, `get_by_id`, `fetch_all`, `create`, `update`, `remove`, `get_options`, `update_status`, `get_entertainment_finished_this_year` |
| `schema.js` | Schemas Zod: criação, atualização, status, `:id`, query strings | `create_entertainment_schema`, `update_entertainment_schema`, `update_entertainment_status_schema`, `entertainment_id_param_schema`, `list_entertainment_query_schema`, `finished_this_year_entertainment_query_schema` |
| `mappers.js` | Página Notion ↔ objeto de entretenimento | `map_page_to_entertainment`, `map_entertainment_to_notion_properties` |
| `backup/notion_export_*.json` | Snapshots de backup do database (dados locais ignorados pelo Git) | — |

## Rotas

| Método | Caminho | Auth | Descrição |
|---|---|---|---|
| `GET` | `/api/entertainment/finished-this-year?year=AAAA` | não | Finalizados no ano (paginação por offset) |
| `GET` | `/api/entertainment` | não | Lista + filtros (`pageSize`, `startCursor`, `search`, `status`, `studios`, `tags`) |
| `GET` | `/api/entertainment/all` | não | Todos os registros |
| `GET` | `/api/entertainment/options` | não | Opções de select/multi_select/status |
| `GET` | `/api/entertainment/:id` | não | Busca por ID |
| `POST` | `/api/entertainment` | **sim** | Cria item (201) |
| `PATCH` | `/api/entertainment/:id` | **sim** | Atualização parcial |
| `PATCH` | `/api/entertainment/:id/status` | **sim** | Troca só o Status (corpo `{ status }`) |
| `DELETE` | `/api/entertainment/:id` | **sim** | Exclusão lógica (`archived: true`) |

## Como funciona

- **Filtros** (`build_filters`): `status` (propriedade tipo *status*), busca por
  `Name` (substring), `studios` e `tags` (multi_select, aceita lista separada
  por vírgula — cada valor vira um filtro).
- **`PATCH /:id/status`**: valida `status` contra as opções **reais** da
  propriedade (via `get_options`, cacheado) — nenhum front depende de lista
  fixa. Status inexistente → 400 listando os valores aceitos; propriedade
  `Status` ausente no database → 500 (erro de configuração do servidor).
- **`/finished-this-year`**: varre `fetch_all()`, considera só registros com
  `date.end` preenchido no ano pedido, ordena por término decrescente e pagina
  com cursor numérico (offset).

## Observações e gotchas

- `/finished-this-year` é registrada **antes** de `router.use(crud_router)`;
  `PATCH /:id/status` vem depois, mas não conflita com `PATCH /:id` (caminho de
  2 segmentos não casa com `/:id` de 1 segmento).
- `update_entertainment_status_schema` **não** tem `nullable` de propósito:
  `null` zeraria o Status no Notion e o mapper apagaria a propriedade — para
  limpar, usar `PATCH /:id`.
- `episodesSeen`/`episodes` passam por pré-processador que converte `''`/inválido
  em `null` e frações em inteiro.
- Corpo estrito no `update_status`: o controller usa `strict` (chave extra → 400),
  nos outros handlers o `z.object` descarta chaves desconhecidas em silêncio.
