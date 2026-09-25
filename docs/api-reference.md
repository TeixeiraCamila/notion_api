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
    { "name": "users", "active": true }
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

| Param         | Tipo   | Obrigatório | Descrição                                               |
| ------------- | ------ | ----------- | ------------------------------------------------------- |
| `pageSize`    | number | Não         | Itens por página (1–100, padrão: 20)                    |
| `startCursor` | string | Não         | Cursor de paginação (de resposta anterior)              |
| `search`      | string | Não         | Busca textual no título                                 |
| `status`      | string | Não         | Filtra por status (ex: `Read`, `Reading`, `To be read`) |
| `wasReadIn`   | string | Não         | Filtra por ano de leitura                               |

**Request:**

```bash
curl "http://localhost:3000/api/books?status=Read&search=dune&pageSize=10"
```

**Response `200`:**

```json
{
  "data": [
    {
      "id": "a1b2c3d4-...",
      "name": "Duna",
      "author": ["Frank Herbert"],
      "status": "Read",
      "totalPages": 688,
      "genres": ["Ficção científica"],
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
  "data": [{ "id": "...", "name": "Duna", "status": "Read", "...": "..." }],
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
  "Tags": ["Ficção científica", "Fantasia", "Romance", "..."],
  "Type": ["Kindle", "Físico", "Audiobook"],
  "Quest": ["Desafio 52 livros", "Clássicos"],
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
  "name": "Duna",
  "author": ["Frank Herbert"],
  "status": "Read",
  "totalPages": 688,
  "currentlyOn": null,
  "wasReadIn": ["2024"],
  "startEnd": { "start": "2024-01-15", "end": "2024-02-20" },
  "cover": ["https://..."],
  "type": ["Kindle"],
  "literaryAtlas": null,
  "rate": "⭐⭐⭐⭐⭐",
  "iHaveCopy": true,
  "firstPublished": "1965",
  "genres": ["Ficção científica"],
  "publishedBy": ["Editora Alpha"],
  "bookSeries": "Saga de Duna",
  "quest": ["Desafio 52 livros"],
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
| `name`           | string             | Sim         | Título do livro                  |
| `author`         | string[]           | Sim         | Lista de autores (mínimo 1)      |
| `status`         | string \| null     | Não         | Status de leitura                |
| `totalPages`     | number (int > 0)   | Não         | Total de páginas                 |
| `currentlyOn`    | number (int ≥ 0)   | Não         | Página atual                     |
| `wasReadIn`      | string[]           | Não         | Anos de leitura                  |
| `startEnd`       | string             | Não         | Data de início (ISO)             |
| `coverUrl`       | string             | Não         | URL da capa                      |
| `type`           | string \| string[] | Não         | Tipo (Kindle, Físico, Audiobook) |
| `literaryAtlas`  | string             | Não         | Atlas literário                  |
| `rate`           | string \| null     | Não         | Avaliação                        |
| `iHaveCopy`      | boolean            | Não         | Possui cópia física              |
| `firstPublished` | string             | Não         | Ano de publicação                |
| `genres`         | string[]           | Não         | Gêneros                          |
| `publishedBy`    | string[]           | Não         | Editoras                         |
| `bookSeries`     | string             | Não         | Nome da série                    |
| `quest`          | string[]           | Não         | Metas/desafios                   |

**Request:**

```bash
curl -X POST http://localhost:3000/api/books \
  -H "Content-Type: application/json" \
  -d '{
    "name": "O Nome do Vento",
    "author": ["Patrick Rothfuss"],
    "status": "To be read",
    "totalPages": 688,
    "genres": ["Fantasia"],
    "iHaveCopy": true
  }'
```

**Response `201`:**

```json
{
  "id": "new-page-id-...",
  "name": "O Nome do Vento",
  "author": ["Patrick Rothfuss"],
  "status": "To be read",
  "totalPages": 688,
  "genres": ["Fantasia"],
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
  "name": "Duna",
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
  "currentlyReading": [{ "id": "...", "name": "Neuromancer", "status": "Reading" }],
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
    { "name": "Ficção científica", "count": 20 },
    { "name": "Fantasia", "count": 12 }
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

Define o `Status` de um item. Pensada para ser consumida por qualquer front: sem
autenticação, corpo estrito e valores validados contra o schema real do Notion.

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

## Users

Base: `/api/users`

> **Nota:** O domínio users usa o client de `books` (ou `entertainment` como fallback). Não tem integração própria.

### `GET /api/users`: Listar usuários

Lista todos os usuários do workspace Notion.

**Query Parameters:**

| Param          | Tipo   | Obrigatório | Descrição                   |
| -------------- | ------ | ----------- | --------------------------- |
| `page_size`    | number | Não         | Itens por página (máx: 100) |
| `start_cursor` | string | Não         | Cursor de paginação         |

**Request:**

```bash
curl http://localhost:3000/api/users
```

**Response `200`:**

```json
{
  "results": [
    {
      "object": "user",
      "id": "user-id-...",
      "type": "person",
      "name": "Camila",
      "person": { "email": "camila@example.com" },
      "avatar_url": "https://..."
    }
  ],
  "has_more": false,
  "next_cursor": null
}
```

---

### `GET /api/users/:id`: Buscar usuário por ID

**Path Parameters:**

| Param | Tipo   | Descrição            |
| ----- | ------ | -------------------- |
| `id`  | string | ID do usuário Notion |

**Response `200`:**

```json
{
  "object": "user",
  "id": "user-id-...",
  "type": "person",
  "name": "Camila",
  "person": { "email": "camila@example.com" },
  "avatar_url": "https://...",
  "workspace_name": "My Workspace"
}
```

**Response `404`:**

```json
{
  "error": "Usuário não encontrado",
  "message": "..."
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
  "availableRoutes": ["/api/books", "/api/entertainment", "/api/users"]
}
```

---

## Autenticação

A API utiliza header `X-User-Id` nas rotas de escrita do domínio de entretenimento (create/update/delete). O ID do usuário é obtido via `GET /api/users`.

Rotas de leitura (GET) são **públicas**: não requerem autenticação.

---

## Notas

- **Soft delete:** `DELETE` arquiva o registro no Notion, não remove permanentemente
- **Cache:** respostas são cacheadas por 5 minutos (TTL 300s). Após create/update/delete, o cache do domínio é invalidado
- **Rate limit:** máximo 3 requests/segundo por domínio (limite do Notion). Chamadas excedentes são enfileiradas
- **Paginação:** use `startCursor` da resposta anterior para buscar a próxima página
- **Conteúdo de páginas:** a API do Notion suporta blocos de conteúdo, mas as rotas de conteúdo (`/:id/content`) ainda não estão expostas nesta API
