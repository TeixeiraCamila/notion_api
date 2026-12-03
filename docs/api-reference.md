# API Reference

REST API unificada para **Books**, **Entertainment**, **Finances** e **Auth** usando Notion como CMS.

**Base URL (local):** `http://localhost:3000`

---

## Conteúdo

- [Sistema](#sistema)
- [Books](#books)
- [Entertainment](#entertainment)
- [Finances](#finances)
- [Formatação de Erros](#formatação-de-erros)
- [Autenticação](#autenticação)
- [Notas](#notas)

---

## Sistema

### `GET /`

Retorna informações da API: versão, status e domínios ativos.

**Response `200`:**

```json
{
  "name": "Notion API Unificada",
  "version": "1.0.0",
  "status": "online",
  "active_domains": ["books", "entertainment", "finances"],
  "domains": [
    {
      "name": "books",
      "active": true,
      "base_path": "/api/books",
      "subdomains": [
        "GET /api/books",
        "GET /api/books?status=Reading&pageSize=10",
        "GET /api/books?genres=Fantasy,Horror",
        "GET /api/books?search=herbert&searchBy=author",
        "GET /api/books/all",
        "GET /api/books/options",
        "GET /api/books/stats",
        "GET /api/books/finished-this-year?year=2026&pageSize=10",
        "GET /api/books/:id",
        "POST /api/books",
        "PATCH /api/books/:id",
        "DELETE /api/books/:id"
      ]
    },
    {
      "name": "entertainment",
      "active": true,
      "base_path": "/api/entertainment",
      "subdomains": [
        "GET /api/entertainment",
        "GET /api/entertainment?status=Watching&pageSize=10",
        "GET /api/entertainment?studios=Ghibli,Film%20House",
        "GET /api/entertainment/all",
        "GET /api/entertainment/options",
        "GET /api/entertainment/finished-this-year?year=2026&pageSize=10",
        "GET /api/entertainment/:id",
        "POST /api/entertainment",
        "PATCH /api/entertainment/:id",
        "PATCH /api/entertainment/:id/status",
        "DELETE /api/entertainment/:id"
      ]
    },
    {
      "name": "finances",
      "active": true,
      "base_path": "/api/finances",
      "subdomains": [
        "GET /api/finances",
        "GET /api/finances/cartao?mes=2026-10",
        "GET /api/finances/stats/cashflow",
        "GET /api/finances/stats/categories",
        "GET /api/finances/stats/resumo",
        "GET /api/finances/accounts/resumo?mes=2026-10",
        "GET /api/finances/accounts/:id/resumo?mes=2026-10",
        "GET /api/finances/expenses?metodo=credito&conta=Papi&de=2026-10-01&ate=2026-10-31",
        "GET /api/finances/expenses/ano/2026",
        "GET /api/finances/expenses/all",
        "GET /api/finances/expenses/options",
        "GET /api/finances/expenses/:id",
        "POST /api/finances/expenses",
        "POST /api/finances/expenses/installments",
        "PATCH /api/finances/expenses/:id",
        "DELETE /api/finances/expenses/:id",
        "GET /api/finances/incomes?conta=Mami&de=2026-10-01&ate=2026-10-31",
        "GET /api/finances/incomes/ano/2026",
        "GET /api/finances/incomes/all",
        "GET /api/finances/incomes/options",
        "GET /api/finances/incomes/:id",
        "POST /api/finances/incomes",
        "PATCH /api/finances/incomes/:id",
        "DELETE /api/finances/incomes/:id",
        "GET /api/finances/transfers?contaOrigem=Mami&contaDestino=Papi",
        "GET /api/finances/transfers/all",
        "GET /api/finances/transfers/options",
        "GET /api/finances/transfers/:id",
        "POST /api/finances/transfers",
        "PATCH /api/finances/transfers/:id",
        "DELETE /api/finances/transfers/:id",
        "GET /api/finances/accounts",
        "GET /api/finances/accounts/all",
        "GET /api/finances/accounts/:id",
        "GET /api/finances/categories",
        "GET /api/finances/categories/all",
        "GET /api/finances/categories/:id",
        "POST /api/finances/categories",
        "PATCH /api/finances/categories/:id",
        "DELETE /api/finances/categories/:id"
      ]
    }
  ]
}
```

Cada `subdomains` lista método, caminho e um exemplo de filtro. Domínios sem env
válida aparecem com `active: false`; a rota `base_path` continua no objeto. O
domínio `auth` não aparece na raiz nem no 404, mesmo quando ativo.

### `GET /health`

Health check para monitoramento.

**Response `200`:**

```json
{
  "status": "ok",
  "timestamp": "2026-08-26T12:00:00.000Z",
  "uptime": 3600.5
}
```

### `GET /books` → redirect `/api/books`

Redirecionamento de conveniência.

### `GET /entertainment` → redirect `/api/entertainment`

Redirecionamento de conveniência.

---

## Books

Base: `/api/books`

### `GET /api/books`: Listar livros

Lista livros com paginação, busca textual e filtros.

**Query Parameters:**

| Param         | Tipo               | Obrigatório | Descrição                                               |
| ------------- | ------------------ | ----------- | ------------------------------------------------------- |
| `pageSize`    | number             | Não         | Itens por página (1–100, padrão: 20)                    |
| `startCursor` | string             | Não         | Cursor de paginação (de resposta anterior)              |
| `search`      | string             | Não         | Busca textual                                           |
| `searchBy`    | string             | Não         | Campo da busca: `title` (padrão), `author` ou `genre`   |
| `status`      | string             | Não         | Filtra por status (ex: `Read`, `Reading`, `To be read`) |
| `wasReadIn`   | string             | Não         | Filtra por ano de leitura                               |
| `genres`      | string \| string[] | Não         | Filtra por gênero; vários valores formam um OR          |

`searchBy` só muda o campo onde `search` é procurado. `title` casa por substring em `Name`;
`author` e `genre` fazem **match parcial** sobre os valores cadastrados, porque o
`multi_select` do Notion só compara por igualdade — `?search=fant&searchBy=genre` traz os
livros de _Fantasy_ e de _Ficção Fantástica_. Busca por autor/gênero sem nenhuma
correspondência responde `200` com `data: []`, sem gastar chamada ao Notion. Valor fora de
`title|author|genre` responde `400`. Sem `searchBy`, vale `title`.

`genres` aceita a chave repetida ou valores separados por vírgula — `?genres=Fantasy&genres=Horror` e
`?genres=Fantasy,Horror` são equivalentes. Os nomes são **case-sensitive** e precisam bater exatamente com
as opções do database (`GET /api/books/options` devolve a lista em `Genres`); gênero desconhecido
responde `400` em vez de retornar lista vazia.

**Request:**

```bash
curl "http://localhost:3000/api/books?status=Read&search=dune&pageSize=10"
curl "http://localhost:3000/api/books?genres=Fantasy,Horror"
curl "http://localhost:3000/api/books?search=herbert&searchBy=author"
curl "http://localhost:3000/api/books?search=fant&searchBy=genre"
```

**Response `200`:**

```json
{
  "data": [
    {
      "id": "a1b2c3d4-...",
      "title": "Duna",
      "author": ["Frank Herbert"],
      "status": "Read",
      "pages": { "totalPages": 688, "currentlyPage": null },
      "genres": ["Science Fiction"],
      "rate": "⭐⭐⭐⭐⭐",
      "wasReadIn": ["2024"],
      "cover": ["https://..."]
    }
  ],
  "pagination": {
    "pageSize": 10,
    "hasMore": true,
    "nextCursor": "abc123..."
  }
}
```

---

### `GET /api/books/all`: Todos os livros

Busca todos os livros sem paginação (paginação automática interna). Útil para estatísticas e selects.

**Request:**

```bash
curl http://localhost:3000/api/books/all
```

**Response `200`:**

```json
{
  "data": [{ "id": "...", "title": "Duna", "status": "Read", "...": "..." }],
  "total": 42
}
```

---

### `GET /api/books/options`: Opções do schema

Retorna as opções disponíveis para campos `select`, `multi_select` e `status` definidos no database Notion.

**Request:**

```bash
curl http://localhost:3000/api/books/options
```

**Response `200`:**

```json
{
  "Status": ["Read", "Reading", "To be read", "Abandoned"],
  "Rate": ["❤", "⭐", "⭐⭐", "⭐⭐⭐", "⭐⭐⭐⭐", "⭐⭐⭐⭐⭐"],
  "Genres": ["Fantasy", "Mystery", "Romance", "..."],
  "Type": ["Audiobook", "Kindle", "Mangá", "Paper"],
  "Atlas": ["Tolkien", "Lovecraft", "..."]
}
```

---

### `GET /api/books/:id`: Buscar livro por ID

Busca um livro específico pelo ID do Notion.

**Path Parameters:**

| Param | Tipo   | Descrição           |
| ----- | ------ | ------------------- |
| `id`  | string | ID da página Notion |

**Request:**

```bash
curl http://localhost:3000/api/books/a1b2c3d4-...
```

**Response `200`:**

```json
{
  "id": "a1b2c3d4-...",
  "title": "Duna",
  "author": ["Frank Herbert"],
  "status": "Read",
  "pages": { "totalPages": 688, "currentlyPage": null },
  "wasReadIn": ["2024"],
  "startEnd": { "start": "2024-01-15", "end": "2024-02-20" },
  "cover": ["https://..."],
  "type": ["Kindle"],
  "literaryAtlas": null,
  "rate": "⭐⭐⭐⭐⭐",
  "iHaveCopy": true,
  "firstPublished": "1965",
  "genres": ["Science Fiction"],
  "publishedBy": "Editora Alpha",
  "seriesInfo": { "bookSeries": "Saga de Duna", "volume": 1 },
  "progress": "100%"
}
```

**Response `404`:**

```json
{
  "error": "NotFoundError",
  "message": "Livro não encontrado",
  "code": "NOT_FOUND"
}
```

---

### `POST /api/books`: Criar livro

Cria um novo livro no banco Notion.

**Request Body (JSON):**

| Campo            | Tipo               | Obrigatório | Descrição                              |
| ---------------- | ------------------ | ----------- | -------------------------------------- |
| `title`          | string             | Sim         | Título do livro                        |
| `author`         | string[]           | Sim         | Lista de autores (mínimo 1)            |
| `status`         | string \| null     | Não         | Status de leitura                      |
| `pages`          | object             | Não         | `{ totalPages, currentlyPage }`        |
| `wasReadIn`      | string[]           | Não         | Anos de leitura                        |
| `startEnd`       | string \| object   | Não         | Data ISO ou `{ start, end }`           |
| `coverUrl`       | string             | Não         | URL da capa                            |
| `type`           | string \| string[] | Não         | Tipo (Audiobook, Kindle, Mangá, Paper) |
| `literaryAtlas`  | string             | Não         | Atlas literário                        |
| `rate`           | string \| null     | Não         | Avaliação                              |
| `iHaveCopy`      | boolean            | Não         | Possui cópia física                    |
| `firstPublished` | string             | Não         | Ano de publicação                      |
| `genres`         | string[]           | Não         | Gêneros                                |
| `publishedBy`    | string             | Não         | Editora                                |
| `seriesInfo`     | object             | Não         | Série e volume                         |

**Request:**

```bash
curl -X POST http://localhost:3000/api/books \
  -H "Content-Type: application/json" \
  -d '{
    "title": "O Nome do Vento",
    "author": ["Patrick Rothfuss"],
    "status": "To be read",
    "pages": { "totalPages": 688 },
    "genres": ["Fantasy"],
    "iHaveCopy": true
  }'
```

**Response `201`:**

```json
{
  "id": "new-page-id-...",
  "title": "O Nome do Vento",
  "author": ["Patrick Rothfuss"],
  "status": "To be read",
  "pages": { "totalPages": 688, "currentlyPage": null },
  "genres": ["Fantasy"],
  "iHaveCopy": true
}
```

**Response `400` (validação):**

```json
{
  "error": "Erro de validação",
  "message": "Autor é obrigatório",
  "details": [{ "path": "author", "message": "Autor é obrigatório" }]
}
```

---

### `PATCH /api/books/:id`: Atualizar livro

Atualiza parcialmente um livro existente. Todos os campos são opcionais (PATCH parcial).

**Path Parameters:**

| Param | Tipo   | Descrição           |
| ----- | ------ | ------------------- |
| `id`  | string | ID da página Notion |

**Request Body:** Mesmos campos do POST, todos opcionais. `startEnd: null` limpa as datas; omitir o campo preserva o valor atual.

**Request:**

```bash
curl -X PATCH http://localhost:3000/api/books/a1b2c3d4-... \
  -H "Content-Type: application/json" \
  -d '{"status": "Read", "rate": "⭐⭐⭐⭐⭐"}'
```

**Response `200`:**

```json
{
  "id": "a1b2c3d4-...",
  "title": "Duna",
  "status": "Read",
  "rate": "⭐⭐⭐⭐⭐",
  "..."
}
```

---

### `DELETE /api/books/:id`: Arquivar livro

Arquiva (soft delete) um livro no Notion. O registro não é removido permanentemente.

**Path Parameters:**

| Param | Tipo   | Descrição           |
| ----- | ------ | ------------------- |
| `id`  | string | ID da página Notion |

**Request:**

```bash
curl -X DELETE http://localhost:3000/api/books/a1b2c3d4-...
```

**Response `200`:**

```json
{
  "success": true,
  "id": "a1b2c3d4-..."
}
```

---

### `GET /api/books/stats`: Estatísticas

Retorna estatísticas agregadas de todos os livros. Páginas, notas, autores e
gêneros são calculados **apenas** sobre os livros com status `Read`;
`statusCounts` cobre a biblioteca inteira.

**Request:**

```bash
curl http://localhost:3000/api/books/stats
```

**Response `200`:**

```json
{
  "totalBooks": 298,
  "currentlyReading": [{ "id": "...", "title": "Neuromancer", "status": "Reading" }],
  "statusCounts": { "Read": 250, "Reading": 3, "To be read": 45 },
  "totalPagesRead": 95000,
  "averagePagesRead": 380,
  "averageRating": "4.1",
  "ratingDistribution": {
    "⭐⭐⭐⭐⭐": 10,
    "⭐⭐⭐⭐": 60,
    "⭐⭐⭐": 40
  },
  "authorsMostRead": [
    { "name": "Frank Herbert", "count": 5 },
    { "name": "Ursula K. Le Guin", "count": 4 }
  ],
  "genresDistribution": [
    { "name": "Fantasy", "count": 20 },
    { "name": "Mystery", "count": 12 }
  ],
  "statsByYear": [
    { "year": 2026, "count": 29 },
    { "year": 2025, "count": 40 }
  ],
  "booksReadInYear": 29,
  "totalPagesReadInYear": 11287
}
```

`statsByYear` vem do multi_select `Was read in` (anos em que o livro **foi**
lido); `totalPagesReadInYear` soma as páginas dos livros `Read` marcados no ano
corrente.

---

### `GET /api/books/finished-this-year`: Livros terminados no ano

Livros com `startEnd.end` no ano pedido, com paginação por offset **e** as
estatísticas agregadas do ano inteiro. Registrada antes de `/:id`.

**Query Parameters:**

| Param         | Tipo   | Obrigatório | Descrição                                     |
| ------------- | ------ | ----------- | --------------------------------------------- |
| `year`        | number | **Sim**     | Ano (1900–2100)                               |
| `pageSize`    | number | Não         | Itens por página (1–100, padrão: 20)          |
| `startCursor` | string | Não         | Cursor numérico da resposta anterior (offset) |

`stats` cobre **todos** os livros terminados no ano, mesmo os que não aparecem
na página pedida. Sem `year` a resposta é `400`.

**Request:**

```bash
curl "http://localhost:3000/api/books/finished-this-year?year=2026&pageSize=2"
```

**Response `200`:**

```json
{
  "year": 2026,
  "stats": {
    "totalBooks": 29,
    "totalPagesRead": 11287,
    "booksWithPages": 29,
    "averagePagesRead": 389,
    "averageRating": "3.3",
    "booksWithRating": 27,
    "ratingDistribution": { "⭐⭐⭐": 16, "⭐⭐⭐⭐": 9, "⭐⭐": 2 },
    "authorsMostRead": [{ "name": "Kass Morgan", "count": 3 }],
    "genresDistribution": [{ "name": "Dystopia", "count": 5 }],
    "formatCounts": [
      { "name": "Kindle", "count": 10 },
      { "name": "Paper", "count": 9 }
    ],
    "statusCounts": { "Read": 28, "DNF": 1 },
    "monthlyFinished": [
      { "month": "2026-01", "count": 5 },
      { "month": "2026-02", "count": 3 }
    ],
    "iHaveCopyCount": 13,
    "longestBook": { "id": "...", "title": "A vontade de Muitos", "pages": 984 },
    "averageReadingDays": 9
  },
  "results": [
    {
      "id": "...",
      "title": "Queenie",
      "startEnd": { "start": "2026-09-27", "end": "2026-10-09" },
      "...": "..."
    }
  ],
  "has_more": true,
  "next_cursor": "2",
  "total_count": 29
}
```

| Campo                                                              | Descrição                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `stats.totalBooks`                                                 | Livros terminados no ano (independe da página)                            |
| `stats.totalPagesRead` / `averagePagesRead`                        | Somatório e média de páginas (`booksWithPages` = base da média)           |
| `stats.averageRating`                                              | Média numérica das notas (`booksWithRating` = base; formato string)       |
| `stats.ratingDistribution` / `genresDistribution` / `formatCounts` | Contagem de notas, gêneros e formatos (Kindle, Paper, Audiobook)          |
| `stats.authorsMostRead`                                            | Top 10 autores                                                            |
| `stats.statusCounts`                                               | Status atual desses livros (ex.: `Read`, `DNF`)                           |
| `stats.monthlyFinished`                                            | Conclusões por mês (`AAAA-MM`), em ordem crescente — pronta para gráfico  |
| `stats.iHaveCopyCount`                                             | Quantos têm cópia física                                                  |
| `stats.longestBook`                                                | Livro mais extenso do ano (`null` se nenhum tem páginas)                  |
| `stats.averageReadingDays`                                         | Dias corridos entre `startEnd.start` e `end`, em média (`null` sem datas) |
| `results`                                                          | Página atual, ordenada por data de término decrescente                    |
| `has_more` / `next_cursor` / `total_count`                         | Paginação por offset (`next_cursor` é string numérica)                    |

Diferença em relação a `/stats`: aqui as métricas cobrem **todos** os livros do
ano (inclusive status `DNF`/outros), porque o critério é a data de término — e
não o status. `averageRating` é `string` (`.toFixed(1)`) nos dois casos.

---

## Entertainment

Base: `/api/entertainment`

### `GET /api/entertainment`: Listar itens

Lista itens de entretenimento com paginação e filtros.

**Query Parameters:**

| Param         | Tipo   | Obrigatório | Descrição                             |
| ------------- | ------ | ----------- | ------------------------------------- |
| `pageSize`    | number | Não         | Itens por página (1–100, padrão: 100) |
| `startCursor` | string | Não         | Cursor de paginação                   |
| `search`      | string | Não         | Busca textual no título               |
| `status`      | string | Não         | Filtra por status                     |
| `studios`     | string | Não         | Filtra por estúdio/streaming          |
| `tags`        | string | Não         | Filtra por gênero/tag                 |

**Request:**

```bash
curl "http://localhost:3000/api/entertainment?status=Watching&pageSize=10"
curl "http://localhost:3000/api/entertainment?studios=Ghibli,Film%20House"
```

`type` **não** existe como filtro: params fora do schema são descartados pelo Zod
(sem erro), então `?type=Anime` responde `200` sem filtrar. `studios` e `tags`
aceitam vários valores separados por vírgula e viram **AND** (o item precisa ter
todos).

**Response `200`:**

```json
{
  "data": [
    {
      "id": "...",
      "name": "Attack on Titan",
      "status": "Completed",
      "type": "Anime",
      "episodesSeen": 87,
      "episodes": 87,
      "rating": "⭐⭐⭐⭐⭐",
      "tags": ["Ação", "Drama"],
      "studios": ["MAPPA"],
      "coverUrl": "https://..."
    }
  ],
  "pagination": {
    "pageSize": 20,
    "hasMore": false,
    "nextCursor": null
  }
}
```

---

### `GET /api/entertainment/all`: Todos os itens

Busca todos os itens sem paginação.

**Response `200`:**

```json
{
  "data": ["..."],
  "total": 58
}
```

---

### `GET /api/entertainment/options`: Opções do schema

Retorna opções disponíveis para campos `select`, `multi_select` e `status`.

**Response `200`:**

```json
{
  "Status": ["Completed", "Watching", "On Hold", "Plan to Watch", "Dropped"],
  "Type": ["Movie", "Series", "Anime", "Documentary", "Game"],
  "Rating": ["⭐", "⭐⭐", "⭐⭐⭐", "⭐⭐⭐⭐", "⭐⭐⭐⭐⭐"],
  "Genres/Tags": ["Ação", "Comédia", "Drama", "Ficção científica", "..."],
  "Studios/Streaming": ["Netflix", "Crunchyroll", "HBO Max", "..."]
}
```

---

### `GET /api/entertainment/:id`: Buscar item por ID

**Path Parameters:**

| Param | Tipo   | Descrição           |
| ----- | ------ | ------------------- |
| `id`  | string | ID da página Notion |

**Response `200`:**

```json
{
  "id": "...",
  "name": "Attack on Titan",
  "status": "Completed",
  "obs": "Maratonei em 3 dias",
  "plot": "A humanidade vive atrás de muralhas...",
  "rating": "⭐⭐⭐⭐⭐",
  "type": "Anime",
  "date": { "start": "2023-01-10", "end": "2023-06-15" },
  "nacionalidade": "Japão",
  "studios": ["MAPPA", "Wit Studio"],
  "tags": ["Ação", "Drama", "Fantasia"],
  "episodesSeen": 87,
  "episodes": 87,
  "coverUrl": "https://...",
  "createdTime": "2023-01-10T12:00:00.000Z",
  "lastEditedTime": "2023-06-15T18:30:00.000Z"
}
```

---

### `POST /api/entertainment`: Criar item

**Request Body (JSON):**

| Campo           | Tipo           | Obrigatório | Descrição                      |
| --------------- | -------------- | ----------- | ------------------------------ |
| `name`          | string         | Sim         | Título                         |
| `status`        | string \| null | Não         | Status                         |
| `obs`           | string \| null | Não         | Texto livre                    |
| `plot`          | string \| null | Não         | Sinopse / enredo               |
| `rating`        | string \| null | Não         | Avaliação                      |
| `type`          | string \| null | Não         | Tipo (Movie, Series, Anime...) |
| `date`          | object \| null | Não         | `{ start, end }` (ISO dates)   |
| `nacionalidade` | string \| null | Não         | País de origem                 |
| `studios`       | string[]       | Não         | Estúdios/streaming             |
| `tags`          | string[]       | Não         | Gêneros                        |
| `episodesSeen`  | number \| null | Não         | Episódios vistos               |
| `episodes`      | number \| null | Não         | Total de episódios             |
| `coverUrl`      | string \| null | Não         | URL da capa                    |

**Request:**

```bash
curl -X POST http://localhost:3000/api/entertainment \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Cyberpunk: Edgerunners",
    "type": "Anime",
    "status": "Completed",
    "episodesSeen": 10,
    "episodes": 10,
    "rating": "⭐⭐⭐⭐",
    "studios": ["Trigger"],
    "tags": ["Ficção científica", "Ação"]
  }'
```

**Response `201`:**

```json
{
  "id": "new-page-id-...",
  "name": "Cyberpunk: Edgerunners",
  "type": "Anime",
  "status": "Completed",
  "episodesSeen": 10,
  "episodes": 10,
  "rating": "⭐⭐⭐⭐",
  "studios": ["Trigger"],
  "tags": ["Ficção científica", "Ação"]
}
```

---

### `PATCH /api/entertainment/:id`: Atualizar item

Atualização parcial. Todos os campos opcionais.

**Request:**

```bash
curl -X PATCH http://localhost:3000/api/entertainment/... \
  -H "Content-Type: application/json" \
  -d '{"episodesSeen": 15, "obs": "Retomei depois de anos"}'
```

**Response `200`:**

```json
{
  "id": "...",
  "name": "One Piece",
  "episodesSeen": 15,
  "obs": "Retomei depois de anos",
  "..."
}
```

---

### `PATCH /api/entertainment/:id/status`: Atualizar apenas o status

Define o `Status` de um item. Corpo estrito e valores validados contra o schema real do Notion.

**Requer autenticação** (`Authorization: Bearer <token>`), como as demais escritas.

**Path Parameters:**

| Param | Tipo   | Descrição           |
| ----- | ------ | ------------------- |
| `id`  | string | ID da página Notion |

**Request Body (JSON):**

| Campo    | Tipo   | Obrigatório | Descrição                                       |
| -------- | ------ | ----------- | ----------------------------------------------- |
| `status` | string | Sim         | Nome exato de uma opção da propriedade `Status` |

**Request:**

```bash
curl -X PATCH http://localhost:3000/api/entertainment/.../status \
  -H "Content-Type: application/json" \
  -d '{"status": "Watching"}'
```

**Response `200`:** o item completo mapeado, no mesmo formato do `PATCH /:id`.

> **Garantia:** num `200`, o campo `status` está sempre presente e não vazio, e
> corresponde a uma das opções da propriedade `Status` no Notion. O valor devolvido é
> o eco do Notion no momento da escrita, não o valor enviado — o front pode usá-lo
> para atualizar o estado local sem refazer `GET /:id`.
>
> Por isso o corpo **não aceita `null`**: isso zeraria o status no Notion e a resposta
> viria sem o campo. Para limpar o status, use `PATCH /api/entertainment/:id` com
> `{"status": null}`.

**Erros:**

| Situação                           | Status | `message`                                                         |
| ---------------------------------- | ------ | ----------------------------------------------------------------- |
| `status` ausente                   | `400`  | `Status é obrigatório`                                            |
| `status` em branco                 | `400`  | `Status não pode ser vazio`                                       |
| Campos extras no corpo             | `400`  | `Esta rota aceita apenas o campo "status". …`                     |
| Valor fora das opções do Notion    | `400`  | `Status inválido: "Foo". Valores aceitos: …`                      |
| `id` malformado (não é UUID)       | `400`  | `path failed validation: …`                                       |
| `id` válido e inexistente          | `404`  | `Entretenimento não encontrado`                                   |
| Sem propriedade `Status` no Notion | `500`  | `Propriedade Status não encontrada no database de entretenimento` |

Para descobrir os valores válidos: `GET /api/entertainment/options` → chave `Status`.

> **CORS:** um front em domínio novo precisa ser liberado em `CORS_ORIGINS`
> (`server.js`). As origens já atendidas estão fixas no código.

---

### `DELETE /api/entertainment/:id`: Arquivar item

Soft delete (arquiva no Notion).

**Response `200`:**

```json
{
  "success": true,
  "id": "..."
}
```

---

### `GET /api/entertainment/finished-this-year`: itens terminados no ano

Itens com `date.end` no ano pedido, com paginação por offset. Registrada antes
das rotas com `:id`. **Não tem `stats`** (diferente do equivalente de books).

**Query Parameters:**

| Param         | Tipo   | Obrigatório | Descrição                                     |
| ------------- | ------ | ----------- | --------------------------------------------- |
| `year`        | number | **Sim**     | Ano (1900–2100)                               |
| `pageSize`    | number | Não         | Itens por página (1–100, padrão: 100)         |
| `startCursor` | string | Não         | Cursor numérico da resposta anterior (offset) |

Sem `year` a resposta é `400` (`Ano inválido`).

**Request:**

```bash
curl "http://localhost:3000/api/entertainment/finished-this-year?year=2026&pageSize=10"
```

**Response `200`:**

```json
{
  "results": [{ "id": "...", "name": "...", "date": { "start": "...", "end": "..." } }],
  "has_more": false,
  "next_cursor": null,
  "total_count": 124,
  "year": 2026
}
```

`next_cursor` é offset numérico em string (não é cursor do Notion).

---

## Finances

Base: `/api/finances`

A env `NOTION_FINANCES_DATABASE_ID` aponta para uma **página** (raiz), não para um database. Na primeira chamada o service descobre os child databases por nome e cacheia o mapa (`finances:databases`). Cada recurso é um database filho: `expenses`, `incomes`, `transfers`, `accounts`, `categories`.

**Método de pagamento não existe como campo.** A despesa referencia uma conta (`conta`) e o método deriva do `Tipo` dela (Débito ou Crédito). Fatura de cartão é uma transferência banco → cartão.

Chaves de escrita (`POST`/`PATCH`/`DELETE`) em expenses, incomes, transfers e categories exigem `Authorization: Bearer <token>`; accounts é somente leitura.

### `GET /api/finances`

Índice dos sub-recursos do domínio.

**Response `200`:**

```json
{
  "data": {
    "resources": ["expenses", "incomes", "transfers", "accounts", "categories"],
    "cartao": "/api/finances/cartao"
  }
}
```

---

### `GET /api/finances/cartao`: limite por cartão

Limite, consumo, disponível e fatura do mês por cartão (contas `Tipo=Crédito`). Cada despesa lançada no cartão reduz `disponivel`; uma transferência banco → cartão (pagamento de fatura) devolve o limite.

**Query Parameters:**

| Param | Tipo   | Obrigatório | Descrição                                    |
| ----- | ------ | ----------- | -------------------------------------------- |
| `mes` | string | Não         | Fatura do mês: `AAAA-MM` (padrão: mês atual) |

**Request:**

```bash
curl "http://localhost:3000/api/finances/cartao?mes=2026-10"
```

**Response `200`:**

```json
{
  "data": [
    {
      "id": "3f1c...",
      "nome": "Papi",
      "limite": 8700,
      "usado": 1100,
      "disponivel": 7600,
      "faturaDoMes": 412.5
    }
  ]
}
```

Fórmulas: `usado = max(0, despesas − (transferências para o cartão + receitas na conta do cartão))`, `disponivel = max(0, limite − usado)`, `faturaDoMes = soma das despesas cujo paymentDate cai no mês` (somadas no campo `usado` quando não pagas).

---

### Expenses `/api/finances/expenses`

`conta` e cada item de `categoria` aceitam **id OU nome** — `"conta":"Papi"` resolve para o id na hora da escrita. `compra` é a self-relation das parcelas de uma compra (o Notion exporta e reciprociza os dois lados); `N Parcela`/`Total de Parcelas` guardam a contagem.

#### `GET /api/finances/expenses`: listar despesas

**Query Parameters:**

| Param          | Tipo                  | Obrigatório | Descrição                                                    |
| -------------- | --------------------- | ----------- | ------------------------------------------------------------ |
| `pageSize`     | number                | Não         | Itens por página (1–100, padrão: 20)                         |
| `startCursor`  | string                | Não         | Cursor de paginação                                          |
| `metodo`       | `debito` or `credito` | Não         | Filtra pelo `Tipo` das contas (não existe campo Método)      |
| `conta`        | string                | Não         | Filtra por conta (id ou nome)                                |
| `categoria`    | string or string[]    | Não         | Filtra por categoria; vírgula ou chave repetida formam um OR |
| `de`           | string                | Não         | Janela inicial de `paymentDate` (AAAA-MM-DD)                 |
| `ate`          | string                | Não         | Janela final de `paymentDate` (AAAA-MM-DD)                   |
| `semCategoria` | boolean               | Não         | `true` traz apenas despesas sem categoria (`is_empty`)       |

A listagem ordena por `Payment Date` decrescente. `metodo` com nenhuma conta do tipo pedido responde `200` com `data: []` sem chamada ao Notion.

**Response `200`:** padrão `{ data, pagination }`, cada item:

```json
{
  "id": "3f1c...",
  "name": "Mercado",
  "amount": 137.5,
  "paymentDate": "2026-10-06",
  "date": "2026-10-06",
  "conta": "3f1c...",
  "categoria": [],
  "compra": ["3f1c...", "3f1c..."],
  "parcelaAtual": 1,
  "totalDeParcelas": 4,
  "contaData": { "id": "3f1c...", "name": "Papi", "tipo": "Crédito" },
  "categoriasData": [{ "id": "3f1c...", "name": "Mercado" }],
  "compraData": [
    {
      "id": "3f1c...",
      "name": "Mercado",
      "amount": 137.5,
      "paymentDate": "2026-10-13",
      "conta": "3f1c...",
      "categoria": [],
      "compra": ["3f1c..."],
      "parcelaAtual": 2,
      "totalDeParcelas": 4
    }
  ]
}
```

`contaData`/`categoriasData`/`compraData` trazem os objetos **completos** das relações (`conta`/`categoria`/`compra` continuam com os ids). Campos sempre presentes: `contaData` é `null` quando a despesa não tem conta, `categoriasData`/`compraData` são `[]` sem categorias/parcelas irmãs. `compraData` embute as parcelas num único nível (sem campos expandidos), evitando recursão infinita na self-relation.

Linha sem título no Notion vem com `name: null` mas **continua nos somatórios** (nunca some do balanço por causa de filtro de listagem).

#### `POST /api/finances/expenses`: criar despesa

**Requer autenticação** (`Authorization: Bearer <token>`).

**Request Body (JSON):**

| Campo             | Tipo           | Obrigatório | Descrição                              |
| ----------------- | -------------- | ----------- | -------------------------------------- |
| `name`            | string         | Sim         | Nome da despesa                        |
| `amount`          | number         | Sim         | Valor                                  |
| `paymentDate`     | string         | Sim         | Data de vencimento (AAAA-MM-DD)        |
| `date`            | string \| null | Não         | Data da compra                         |
| `conta`           | string         | Sim         | Id ou nome da conta/cartão             |
| `categoria`       | string[]       | Não         | Ids ou nomes de categorias             |
| `compra`          | string[]       | Não         | Ids das parcelas irmãs (self-relation) |
| `parcelaAtual`    | number         | Não         | Número da parcela                      |
| `totalDeParcelas` | number         | Não         | Total de parcelas                      |

**Request:**

```bash
curl -X POST http://localhost:3000/api/finances/expenses \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Mercado","amount":137.5,"paymentDate":"2026-10-06","conta":"Papi","totalDeParcelas":4}'
```

**Response `201`:** a despesa criada no **top-level** (sem envoltório `data`), com `conta` já como id. Mesmo formato do `GET /:id`.

**Erros:**

| Situação                                       | Status | `message`                                                                                                              |
| ---------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| `name`/`amount`/`paymentDate`/`conta` ausentes | `400`  | `Nome é obrigatório`, `Valor é obrigatório`, `Data de pagamento é obrigatória (use AAAA-MM-DD)`, `Conta é obrigatória` |
| Conta inexistente                              | `400`  | `Conta não encontrada: X`                                                                                              |
| Categoria inexistente                          | `400`  | `Categoria não encontrada: X`                                                                                          |

#### `POST /api/finances/expenses/installments`: compra parcelada em lote

**Requer autenticação** (`Authorization: Bearer <token>`). Cria N despesas em um
único request e as liga entre si pela self-relation `Compra`. Registrada **antes**
do sub-router `/expenses` (ordem de registro do Express).

**Request Body (JSON):**

| Campo             | Tipo     | Obrigatório | Descrição                                                   |
| ----------------- | -------- | ----------- | ----------------------------------------------------------- |
| `name`            | string   | Sim         | Nome da compra (vai para todas as parcelas)                 |
| `totalAmount`     | number   | Sim         | Valor **total** da compra (não da parcela)                  |
| `purchaseDate`    | string   | Sim         | Data da compra (AAAA-MM-DD)                                 |
| `parcelas`        | number   | Não         | Quantidade de parcelas, 1–72 (padrão: 1)                    |
| `conta`           | string   | Sim         | Id ou nome da conta/cartão                                  |
| `categoria`       | string[] | Não         | Ids ou nomes de categorias                                  |
| `parcelasValores` | array    | Não         | `{ amount, paymentDate, parcelaAtual?, skip? }` por parcela |

**Request:**

```bash
curl -X POST http://localhost:3000/api/finances/expenses/installments \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Mercado","totalAmount":1650,"purchaseDate":"2026-10-06","parcelas":12,"conta":"Papi"}'
```

**Response `201`:** `{ "data": [parcela1, parcela2, ...] }` — parcelas enriquecidas
no mesmo formato do `GET /expenses`.

**Regras (validadas no servidor):**

- `parcelas > 1` exige conta com `Tipo = Crédito` → `400` `Compras parceladas só podem ser feitas em contas de crédito: "X" é Débito`.
- `parcelasValores.length !== parcelas` → `400` `Quantidade de parcelasValores difere de 'parcelas'`.
- Soma de `parcelasValores` divergindo de `totalAmount` (tolerância 0,01) → `400` `Soma dos valores das parcelas difere do valor total (tolerância 0,01)`.
- `parcelasValores[].skip: true` (padrão `false`) marca linha removida no front: a validação usa a tabela inteira, mas essa linha **não é criada**. `parcelas`, `totalAmount`, `parcelaAtual` e `totalDeParcelas` permanecem originais; response traz só as parcelas criadas.
- Sem `parcelasValores`, os valores são distribuídos em centavos com o resto na última parcela, e as datas avançam mês a mês — no crédito a 1ª parcela cai no **mês seguinte** à compra, com clamp para o último dia do mês destino.
- **Não é atômico:** falha no meio deixa as parcelas já criadas no Notion.

#### `PATCH /api/finances/expenses/:id`: atualizar despesa

Atualização parcial, todos os campos opcionais. `paymentDate: null` limpa a data; `compra: null` limpa a relação. `conta` **não aceita `null`**: a relação é obrigatória e só pode trocar de conta, não sumir.

**Response `200`:** despesa atualizada (top-level).

#### `DELETE /api/finances/expenses/:id`: arquivar despesa

Soft delete (arquiva no Notion).

**Response `200`:**

```json
{
  "success": true,
  "id": "..."
}
```

#### `GET /api/finances/expenses/:id`, `/all` e `/options`

Mesmo padrão das demais rotas: `/:id` busca um item, `/all` busca tudo (paginação automática), `/options` devolve as opções de select do database (a primeira chamada dispara o discovery do database filho e custa uma chamada extra ao Notion).

#### `GET /api/finances/expenses/ano/:ano`: despesas do ano

Todas as despesas com `Payment Date` no ano informado, **sem paginação**. `:ano` é um path param no formato `AAAA` (formato diferente → `400` com `Ano inválido (use AAAA)`).

**Request:**

```bash
curl http://localhost:3000/api/finances/expenses/ano/2026
```

**Response `200`:** `{ data, total }` — mesmo item enriquecido do `GET /expenses` (`contaData`/`categoriasData`/`compraData`), ordenado por `Payment Date` decrescente. Ano sem despesas responde `200` com `data: []` e `total: 0`.

**Filtro feito no servidor sobre o `fetch_all` cacheado** (pagina tudo uma vez e fatia por `paymentDate.startsWith('AAAA-')`), então não há limite de 20/100 itens nem custo extra de paginação por request.

---

### Incomes `/api/finances/incomes`

Receitas. Campos do POST: `name`, `amount`, `date` e `conta` (obrigatórios; `conta` aceita id ou nome). Relação no Notion é `Accounts` (plural). Filtros de listagem: `de`/`ate` (Data), `conta`. Sub-rotas: `/`, `/all`, `/options`, `/:id`, mais `POST`, `PATCH /:id`, `DELETE /:id` (autenticados).

Assim como nas despesas, a resposta traz `conta` (id) **e** `contaData` com o objeto completo da conta (`null` quando sem conta).

**Request:**

```bash
curl -X POST http://localhost:3000/api/finances/incomes \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Salário","amount":5000,"date":"2026-10-05","conta":"Mami"}'
```

---

### Transfers `/api/finances/transfers`

Transferência entre contas. Campos do POST: `amount`, `de` e `para` (obrigatórios; aceitam id ou nome), `date` opcional, `name` opcional. Quando `name` não vem, a API monta `"De → Para"` (ex: `Mami → Papi`). Pagar a fatura do cartão é uma transferência banco → cartão. Filtros de listagem: `de`/`ate`, `contaOrigem`, `contaDestino`. Todas as sub-rotas de CRUD, com escritas autenticadas.

---

### Accounts `/api/finances/accounts` (somente leitura)

Referência de contas/cartões, mantida no Notion. Sem `POST`/`PATCH`/`DELETE`. Sub-rotas: `/`, `/all`, `/:id`.

**Response `200`:**

```json
{
  "data": [
    {
      "id": "3f1c...",
      "name": "Papi",
      "tipo": "Crédito",
      "saldoInicial": null,
      "limite": 8700,
      "diaFechamento": null,
      "diaVencimento": null,
      "saldo": -1100
    }
  ],
  "pagination": { "pageSize": 20, "hasMore": false, "nextCursor": null }
}
```

`saldo` vem da fórmula `Balance` do Notion (`Initial Amount + receitas − despesas ± transferências`). Campos vazios são omitidos da resposta.

#### `GET /api/finances/accounts/resumo?mes=AAAA-MM&id=UUID`: resumo mensal das contas

Retorna, para cada conta solicitada, o saldo final calculado e os totais de
despesas e receitas do período. Sem `id`, retorna esses valores para todas as
contas. Transferências afetam o saldo, mas não entram nos totais de despesas e
receitas. Despesas usam `Payment Date` (com fallback para `Date`).

**Request:**

```bash
curl "http://localhost:3000/api/finances/accounts/resumo?mes=2026-10"
curl "http://localhost:3000/api/finances/accounts/resumo?mes=2026-10&id=3f1c7a2b-5324-81ab-ac9b-ec77f8a2e87d"
```

`mes` é obrigatório no formato `AAAA-MM`; `id` é opcional. A rota é pública,
como as demais rotas `GET` do domínio. O caminho legado
`GET /api/finances/accounts/:id/resumo?mes=AAAA-MM` continua aceito.

**Response `200`:**

```json
{
  "data": [
    {
      "id": "3f1c7a2b-5324-81ab-ac9b-ec77f8a2e87d",
      "nome": "Conta principal",
      "saldo": 2450,
      "totalExpenses": 550,
      "totalIncomes": 1000
    }
  ]
}
```

`saldo` é o saldo no fim do mês: saldo inicial da conta mais receitas e
transferências recebidas, menos despesas e transferências enviadas até o período
selecionado. Mês inválido retorna `400`; conta inexistente retorna `404`.

---

### Categories `/api/finances/categories`

Referência de categorias no Notion. Sub-rotas: `/`, `/all`, `/:id`. Campos: `id`, `name`, `orcamentoMensal` (`Monthly Budget`). `POST /` (nome + `orcamentoMensal` opcional) e `PATCH`/`DELETE /:id` exigem Bearer token — o `DELETE` arquiva a página no Notion.

---

## Formatação de Erros

### Erros de validação (400)

Retornados quando a entrada não passa na validação Zod (`format_zod_error` em
`lib/domains/shared/validation.js`). A chave `error` é fixa — `"Erro de validação"`
— e **não** tem `code`:

```json
{
  "error": "Erro de validação",
  "message": "Autor é obrigatório",
  "details": [{ "path": "author", "message": "Autor é obrigatório" }]
}
```

`details[].path` é o caminho do campo com pontos como separador (`pages.totalPages`).

### Erros de sessão (401)

Toda escrita sem `Authorization: Bearer` (ou com token inválido/expirado) passa pelo
`require_auth` e responde:

```json
{
  "error": "AuthenticationError",
  "message": "Autenticação necessária",
  "code": "AUTHENTICATION_ERROR"
}
```

Com token presente mas inválido, `message` vem do verificador (`Token inválido` /
`Sessão expirada`) — o `code` continua `AUTHENTICATION_ERROR`.

### Erros do Notion (404, 401, 403, 429, 500)

Mapeados automaticamente via `map_notion_error`:

```json
{
  "error": "NotFoundError",
  "message": "Livro não encontrado",
  "code": "NOT_FOUND"
}
```

| Status | Código                 | Descrição                                      |
| ------ | ---------------------- | ---------------------------------------------- |
| 400    | `VALIDATION_ERROR`     | Dados de entrada inválidos                     |
| 401    | `AUTHENTICATION_ERROR` | Sessão ausente/inválida ou credencial recusada |
| 403    | `FORBIDDEN`            | Acesso negado                                  |
| 404    | `NOT_FOUND`            | Recurso não encontrado                         |
| 429    | `RATE_LIMITED`         | Limite de requisições atingido                 |
| 500    | `INTERNAL_ERROR`       | Erro interno do servidor                       |
| 500    | `NOTION_ERROR`         | Erro na API do Notion                          |

### Erro CORS (403)

O middleware do `cors` rejeita origens fora da allowlist com um `Error` simples
(não é `AppError`), então a resposta sai com `error: "Error"` e **sem** `code`:

```json
{ "error": "Error", "message": "Bloqueado pelo CORS: Domínio não autorizado" }
```

### Rota não encontrada (404)

```json
{
  "error": "Rota não encontrada",
  "message": "A rota /api/invalido não existe",
  "availableRoutes": ["/api/books", "/api/entertainment", "/api/finances"]
}
```

---

## Autenticação

As rotas de escrita (`POST`, `PATCH`, `DELETE`) de `books`, `entertainment` e `finances` (expenses/incomes/transfers/categories, incl. `POST /expenses/installments`) exigem header `Authorization: Bearer <token>`. Sem token ou com token inválido, a resposta é `401` (`Autenticação necessária` / `Token inválido` / `Sessão expirada`).

Rotas de leitura (`GET`) são **públicas**: não requerem autenticação. `accounts` é somente leitura, então não tem escrita protegida — `POST/PATCH/DELETE` inexistente cai no 404.

### `POST /api/auth/login`

**Requer autenticação:** não. Emite o token da sessão (validade de 30 dias).

**Request:**

```json
{ "email": "voce@exemplo.com", "codigo": "<AUTH_ACCESS_CODE>" }
```

**Response `200`:**

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "uuid-do-usuario",
    "name": "Teixeira",
    "email": "voce@exemplo.com",
    "avatar_url": "https://...",
    "nivel": "dona"
  }
}
```

**Erros:** `400` Zod (`Informe o email.` / `Informe um email válido.` / `Informe o código de acesso.`); `401` `O código não confere.` (conferido **antes** de procurar o email) ou `Esse email não está no arquivo.`

### `GET /api/auth/me`

**Requer autenticação:** `Bearer` obrigatório. Devolve a identidade da sessão (payload do JWT):

```json
{ "user": { "id": "uuid-do-usuario", "name": "Teixeira", "nivel": "dona" } }
```

Fluxo completo, porquê de cada decisão e histórico: [`docs/auth.md`](./auth.md).

> O header `X-User-Id` aparece em versões antigas desta documentação. Ele nunca foi implementado no backend — use `Authorization: Bearer`.

---

## Notas

- **Soft delete:** `DELETE` arquiva o registro no Notion, não remove permanentemente
- **Cache:** respostas são cacheadas por 5 minutos (TTL 300s). Em finances cada recurso tem prefixo próprio (`finances:expenses:*`, `finances:accounts:*`). Após create/update/delete, o cache do domínio é invalidado
- **Rate limit:** máximo 3 requests/segundo por domínio de integração (limite do Notion — não é por IP). Chamadas excedentes são enfileiradas
- **Paginação:** use `startCursor` da resposta anterior para buscar a próxima página
- **Validação de `:id`:** em `finances` o id é validado como UUID (`400` `ID da despesa inválido`, em pt-BR); em `books` e `entertainment` ainda aceita qualquer string — um id malformado devolve o `400` do Notion **em inglês** (`path failed validation: ...`). Pendência registrada no `AGENTS.md`
- **Conteúdo de páginas:** a API do Notion suporta blocos de conteúdo (`append_page_content`/`update_page_content` em `books/service.js`), mas as rotas de conteúdo (`/:id/content`) ainda não estão expostas nesta API
- **Mudou a API?** `docs/atualizar-documentacao.md` lista os arquivos a atualizar em cada repositório do workspace
