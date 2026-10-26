# Domínio `books`

Biblioteca pessoal de livros (database Notion `Books`): CRUD com busca/filtros,
estatísticas agregadas e conteúdo da página. Montado em `/api/books`.

CRUD completo gerado pela factory + extensões próprias (stats, conteúdo).

## Arquivos

| Arquivo                     | O que faz                                                                                             | Exports                                                                                                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routes.js`                 | Monta as 7 rotas padrão via factory + extras (`/stats`, `/finished-this-year`); escritas autenticadas | `router` (default)                                                                                                                                                                          |
| `controller.js`             | 7 handlers re-exportados da factory + 2 específicos                                                   | `{ list, get_all, get_by_id, create, update, remove, get_options }`, `get_stats`, `get_finished_this_year`                                                                                  |
| `service.js`                | Service base (factory) + filtros, busca por atalho, estatísticas e conteúdo de blocos                 | `list`, `get_by_id`, `fetch_all`, `create`, `update`, `remove`, `get_options`, `get_domain`, `get_book_stats`, `get_books_finished_this_year`, `append_page_content`, `update_page_content` |
| `schema.js`                 | Schemas Zod: criação, atualização, conteúdo, `:id`, query strings                                     | `create_book_schema`, `update_book_schema`, `create_content_schema`, `book_id_param_schema`, `book_search_by_schema`, `list_books_query_schema`, `finished_this_year_books_query_schema`    |
| `mappers.js`                | Página Notion ↔ objeto do livro (e clone com proteção contra referência circular)                     | `map_page_to_book`, `map_book_to_notion_properties`                                                                                                                                         |
| `backup/notion_export.json` | Exportação de segurança do database (dado, não código)                                                | —                                                                                                                                                                                           |

## Rotas

| Método   | Caminho                                   | Auth    | Descrição                                                                                                        |
| -------- | ----------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/books`                              | não     | Lista com paginação + filtros (`pageSize`, `startCursor`, `search`, `searchBy`, `status`, `wasReadIn`, `genres`) |
| `GET`    | `/api/books/all`                          | não     | Todos os registros (sem paginação)                                                                               |
| `GET`    | `/api/books/options`                      | não     | Opções de select/multi_select/status do schema                                                                   |
| `GET`    | `/api/books/stats`                        | não     | Estatísticas agregadas (registrada antes de `/:id`)                                                              |
| `GET`    | `/api/books/finished-this-year?year=AAAA` | não     | Livros terminados no ano (paginação por offset) + `stats` agregadas do ano inteiro                               |
| `GET`    | `/api/books/:id`                          | não     | Busca por ID                                                                                                     |
| `POST`   | `/api/books`                              | **sim** | Cria livro (201)                                                                                                 |
| `PATCH`  | `/api/books/:id`                          | **sim** | Atualização parcial                                                                                              |
| `DELETE` | `/api/books/:id`                          | **sim** | Exclusão lógica (`archived: true`)                                                                               |

## Como funciona

- **Filtros** (`build_filters`): status (select), busca textual em `Name` (title,
  casa por substring) ou `Author`/`Genres` (multi_select), ano de leitura e
  gêneros (OR entre si).
- **Busca por autor/gênero**: o `multi_select.contains` do Notion só casa por
  igualdade — o service pré-filtra as opções que contêm o termo (ignora
  maiúsculas/minúsculas) antes de montar o filtro. Sem correspondência, `list()`
  devolve página vazia em vez de mandar `or: []` (que o Notion rejeita com 400).
- **`GET /stats`**: agrega `totalBooks`, `currentlyReading`, `statusCounts`,
  páginas/ratings (média, distribuição), autores e gêneros mais lidos, leituras
  por ano. Helpers de agregação ficam no fim do `service.js`.
- **`GET /finished-this-year`**: além da lista paginada, devolve `stats`
  calculadas sobre **todos** os livros terminados no ano (mesmo sem aparecer na
  página pedida): `totalBooks`, `totalPagesRead`, `averagePagesRead`,
  `averageRating` + `ratingDistribution`, `authorsMostRead`,
  `genresDistribution`, `formatCounts`, `statusCounts`, `monthlyFinished`
  (conclusões por mês), `iHaveCopyCount`, `longestBook` e `averageReadingDays`.
  A agregação vem de `aggregate_book_stats()`, a mesma base usada por `/stats`
  (lá aplicada só aos livros com status `Read`).
- **Conteúdo**: `append_page_content` anexa blocos Notion ao fim da página;
  `update_page_content` apaga todos os blocos (sequencial, respeitando o rate
  limit) e insere os novos. Hoje **não têm rota** — usados internamente/pendentes
  de endpoint (`create_content_schema` também existe sem uso).

## Observações e gotchas

- `/stats` e `/finished-this-year` são registradas via `extra_get_routes`
  **antes** de `/:id` (gotcha do Express: a primeira camada que casa o path ganha).
- `seriesInfo.bookSeries` e `volume` aceitam `null`: é a única forma de o Notion
  limpar um select (string vazia viraria `select: { name: '' }` → 400).
- `?genres=A&genres=B` (array) e `?genres=A,B` (string) são normalizados pelo
  schema — Express 5 usa o parser _simple_.
- `update_book_schema` aceita `startEnd` como string **ou** objeto `{ start, end }`.
