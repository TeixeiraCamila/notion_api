# API Reference

REST API unificada para **Books** e **Entertainment** usando Notion como CMS.

**Base URL (local):** `http://localhost:3000`

---

## Conteúdo

- [Sistema](#sistema)
- [Books](#books)
- [Entertainment](#entertainment)
- [Users](#users)
- [Formatação de Erros](#formatação-de-erros)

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
  "activeDomains": ["books", "entertainment"],
  "domains": [
    { "name": "books", "active": true },
    { "name": "entertainment", "active": true },
    { "name": "auth", "active": true }
  ]
}
```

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
| `search`      | string             | Não         | Busca textual                                         |
| `searchBy`    | string             | Não         | Campo da busca: `title` (padrão), `author` ou `genre` |
| `status`      | string             | Não         | Filtra por status (ex: `Read`, `Reading`, `To be read`) |
| `wasReadIn`   | string             | Não         | Filtra por ano de leitura                               |
| `genres`      | string \| string[] | Não         | Filtra por gênero; vários valores formam um OR          |

`searchBy` só muda o campo onde `search` é procurado. `title` casa por substring em `Name`;
`author` e `genre` fazem **match parcial** sobre os valores cadastrados, porque o
`multi_select` do Notion só compara por igualdade — `?search=fant&searchBy=genre` traz os
livros de *Fantasy* e de *Ficção Fantástica*. Busca por autor/gênero sem nenhuma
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
  "error": "Livro não encontrado",
  "message": "Livro não encontrado",
  "code": "NOT_FOUND"
}
```

---

### `POST /api/books`: Criar livro

Cria um novo livro no banco Notion.

**Request Body (JSON):**

| Campo            | Tipo               | Obrigatório | Descrição                        |
| ---------------- | ------------------ | ----------- | -------------------------------- |
| `title`          | string             | Sim         | Título do livro                  |
| `author`         | string[]           | Sim         | Lista de autores (mínimo 1)      |
| `status`         | string \| null     | Não         | Status de leitura                |
| `pages`          | object             | Não         | `{ totalPages, currentlyPage }`  |
| `wasReadIn`      | string[]           | Não         | Anos de leitura                  |
| `startEnd`       | string             | Não         | Data de início (ISO)             |
| `coverUrl`       | string             | Não         | URL da capa                      |
| `type`           | string \| string[] | Não         | Tipo (Audiobook, Kindle, Mangá, Paper) |
| `literaryAtlas`  | string             | Não         | Atlas literário                  |
| `rate`           | string \| null     | Não         | Avaliação                        |
| `iHaveCopy`      | boolean            | Não         | Possui cópia física              |
| `firstPublished` | string             | Não         | Ano de publicação                |
| `genres`         | string[]           | Não         | Gêneros                          |
| `publishedBy`    | string             | Não         | Editora                          |
| `seriesInfo`     | object             | Não         | Série e volume                   |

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
  "error": "Validation Error",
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

**Request Body:** Mesmos campos do POST, todos opcionais.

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

Retorna estatísticas agregadas de todos os livros.

**Request:**

```bash
curl http://localhost:3000/api/books/stats
```

**Response `200`:**

```json
{
  "totalBooks": 42,
  "currentlyReading": [{ "id": "...", "title": "Neuromancer", "status": "Reading" }],
  "statusCounts": {
    "Read": 35,
    "Reading": 3,
    "To be read": 4
  },
  "totalPagesRead": 12500,
  "averagePagesPerBook": 357,
  "ratingDistribution": {
    "⭐⭐⭐⭐⭐": 10,
    "⭐⭐⭐⭐": 15,
    "⭐⭐⭐": 8,
    "⭐⭐": 2
  },
  "topAuthors": [
    { "name": "Frank Herbert", "count": 5 },
    { "name": "Ursula K. Le Guin", "count": 4 }
  ],
  "topGenres": [
    { "name": "Fantasy", "count": 20 },
    { "name": "Mystery", "count": 12 }
  ],
  "readingsByYear": [
    { "year": 2024, "count": 15, "pages": 5200 },
    { "year": 2023, "count": 12, "pages": 4100 }
  ]
}
```

---

## Entertainment

Base: `/api/entertainment`

### `GET /api/entertainment`: Listar itens

Lista itens de entretenimento com paginação e filtros.

**Query Parameters:**

| Param         | Tipo   | Obrigatório | Descrição                            |
| ------------- | ------ | ----------- | ------------------------------------ |
| `pageSize`    | number | Não         | Itens por página (1–100, padrão: 20) |
| `startCursor` | string | Não         | Cursor de paginação                  |
| `search`      | string | Não         | Busca textual no título              |
| `status`      | string | Não         | Filtra por status                    |
| `studios`     | string | Não         | Filtra por estúdio/streaming         |
| `tags`        | string | Não         | Filtra por gênero/tag                |

**Request:**

```bash
curl "http://localhost:3000/api/entertainment?status=Completed&type=Anime"
```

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
  "progress": "Completo",
  "rating": "⭐⭐⭐⭐⭐",
  "type": "Anime",
  "date": { "start": "2023-01-10", "end": "2023-06-15" },
  "nacionalidade": "Japão",
  "studios": ["MAPPA", "Wit Studio"],
  "tags": ["Ação", "Drama", "Fantasia"],
  "episodesSeen": 87,
  "episodes": 87,
  "coverUrl": "https://...",
  "quest": ["Desafio 100 animes"],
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
| `progress`      | string \| null | Não         | Progresso textual              |
| `rating`        | string \| null | Não         | Avaliação                      |
| `type`          | string \| null | Não         | Tipo (Movie, Series, Anime...) |
| `date`          | object \| null | Não         | `{ start, end }` (ISO dates)   |
| `nacionalidade` | string \| null | Não         | País de origem                 |
| `studios`       | string[]       | Não         | Estúdios/streaming             |
| `tags`          | string[]       | Não         | Gêneros                        |
| `episodesSeen`  | number \| null | Não         | Episódios vistos               |
| `episodes`      | number \| null | Não         | Total de episódios             |
| `coverUrl`      | string \| null | Não         | URL da capa                    |
| `quest`         | string[]       | Não         | Metas/desafios                 |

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
  -d '{"episodesSeen": 15, "progress": "Em andamento"}'
```

**Response `200`:**

```json
{
  "id": "...",
  "name": "One Piece",
  "episodesSeen": 15,
  "progress": "Em andamento",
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

## Formatação de Erros

### Erros de validação (400)

Retornados quando a entrada não passa na validação Zod:

```json
{
  "error": "Validation Error",
  "message": "Autor é obrigatório",
  "details": [{ "path": "author", "message": "Autor é obrigatório" }]
}
```

### Erros do Notion (404, 401, 403, 429, 500)

Mapeados automaticamente via `mapNotionError`:

```json
{
  "error": "NotFoundError",
  "message": "Livro não encontrado",
  "code": "NOT_FOUND"
}
```

| Status | Código                 | Descrição                      |
| ------ | ---------------------- | ------------------------------ |
| 400    | `VALIDATION_ERROR`     | Dados de entrada inválidos     |
| 401    | `AUTHENTICATION_ERROR` | Chave de API inválida          |
| 403    | `FORBIDDEN`            | Acesso negado                  |
| 404    | `NOT_FOUND`            | Recurso não encontrado         |
| 429    | `RATE_LIMITED`         | Limite de requisições atingido |
| 500    | `INTERNAL_ERROR`       | Erro interno do servidor       |
| 500    | `NOTION_ERROR`         | Erro na API do Notion          |

### Erro CORS (403)

```json
{
  "error": "Bloqueado pelo CORS: Domínio não autorizado"
}
```

### Rota não encontrada (404)

```json
{
  "error": "Rota não encontrada",
  "message": "A rota /api/invalido não existe",
  "availableRoutes": ["/api/books", "/api/entertainment", "/api/auth"]
}
```

---

## Autenticação

As rotas de escrita (`POST`, `PATCH`, `DELETE`) de `books` e `entertainment` exigem header `Authorization: Bearer <token>`. O token sai de `POST /api/auth/login` com `{ "email": "...", "codigo": "..." }` e vale 30 dias. Sem token ou com token inválido, a resposta é `401`.

Rotas de leitura (GET) são **públicas**: não requerem autenticação.

> O header `X-User-Id` aparece em versões antigas desta documentação. Ele nunca foi implementado no backend — use `Authorization: Bearer`.

---

## Notas

- **Soft delete:** `DELETE` arquiva o registro no Notion, não remove permanentemente
- **Cache:** respostas são cacheadas por 5 minutos (TTL 300s). Após create/update/delete, o cache do domínio é invalidado
- **Rate limit:** máximo 3 requests/segundo por domínio (limite do Notion). Chamadas excedentes são enfileiradas
- **Paginação:** use `startCursor` da resposta anterior para buscar a próxima página
- **Conteúdo de páginas:** a API do Notion suporta blocos de conteúdo, mas as rotas de conteúdo (`/:id/content`) ainda não estão expostas nesta API
