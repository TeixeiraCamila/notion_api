# Notion API

REST API unificada que utiliza o Notion como CMS (headless CMS) para gerenciar livros (_Books_) e entretenimento (_Entertainment_). Cada domínio opera de forma independente com suas próprias credenciais e banco de dados no Notion.

## Tecnologias

- **Express 5** — Framework web
- **@notionhq/client** — Cliente oficial da API do Notion
- **NodeCache** — Cache em memória com TTL
- **Zod** — Validação de schemas de entrada
- **CORS** — Controle de acesso cross-origin
- **dotenv** — Gerenciamento de variáveis de ambiente

## Funcionalidades

- CRUD completo para Books e Entertainment
- Paginação cursor-based
- Busca por título e filtro por status
- Cache inteligente com invalidação automática
- Rate limit e retry com backoff para a API do Notion
- Opções dinâmicas via schema do Notion
- Estatísticas computadas para livros
- Sistema de health check
- Arquitetura de domínios desacoplados
- Autenticação via `X-User-Id` header

## Arquitetura

O projeto segue uma arquitetura de **domínios independentes**. Cada domínio (books, entertainment) possui sua própria configuração do Notion e expõe suas rotas apenas se as variáveis de ambiente correspondentes estiverem definidas.

```
server.js
└── lib/
    ├── client.js       # Singleton do cliente Notion + cache global
    ├── rateLimiter.js  # Token bucket por domínio (3 req/s)
    ├── errors.js       # Classes de erro padronizadas
    └── domains/
        ├── factory.js        # Factory genérica (service + controller + routes)
        ├── index.js          # Registro de domínios
        ├── books/            # Domínio de livros
        │   ├── routes.js     # Rotas (factory + /stats)
        │   ├── controller.js # Handlers (factory + getStats)
        │   ├── service.js    # CRUD (factory + extensões)
        │   ├── schema.js     # Schemas Zod
        │   └── mappers.js    # Mapeamento Notion ↔ API
        ├── entertainment/    # Domínio de entretenimento
        │   └── ...           # Mesma estrutura (100% via factory)
        └── shared/
            ├── validation.js # formatZodError centralizado
            └── users.js      # Domínio compartilhado de usuários
```

Cada domínio implementa o padrão **Router → Controller → Service → Mapper**, com validação via Zod na camada de controller.

## Estrutura de Pastas

```
/
├── server.js              # Entry point + middlewares globais
├── lib/
│   ├── client.js          # Cliente Notion + cache + rate limit call
│   ├── rateLimiter.js     # Token bucket por domínio
│   ├── errors.js          # Hierarquia de erros + errorHandler
│   └── domains/
│       ├── factory.js     # Factory genérica de domínios
│       ├── index.js       # Registro de domínios
│       ├── books/         # CRUD de livros
│       │   ├── routes.js
│       │   ├── controller.js
│       │   ├── service.js
│       │   ├── schema.js
│       │   └── mappers.js
│       ├── entertainment/ # CRUD de entretenimento
│       │   └── ...        # Mesma estrutura (100% via factory)
│       └── shared/
│           ├── validation.js # formatZodError centralizado
│           └── users.js      # Consulta de usuários Notion
├── .env.example           # Template de variáveis de ambiente
├── package.json
├── vercel.json            # Configuração de deploy
└── README.md
```

## Instalação

```bash
npm install
cp .env.example .env
# Edite .env com suas credenciais do Notion
npm run dev
```

## Variáveis de Ambiente

```env
NODE_ENV=development
PORT=3000

# Credenciais do banco Books (opcional)
NOTION_BOOKS_API_KEY=secret_...
NOTION_BOOKS_DATABASE_ID=...

# Credenciais do banco Entertainment (opcional)
NOTION_ENTERTAINMENT_API_KEY=secret_...
NOTION_ENTERTAINMENT_DATABASE_ID=...

# Origens adicionais para CORS (separadas por vírgula)
CORS_ORIGINS=http://localhost:5173,http://localhost:5174
```

> Domínios sem credenciais são ignorados automaticamente.

## Scripts

| Comando                | Descrição                                       |
| ---------------------- | ----------------------------------------------- |
| `npm run dev`          | Inicia servidor com hot-reload (`node --watch`) |
| `npm start`            | Inicia servidor em produção                     |
| `npm run vercel-build` | Build para deploy na Vercel                     |

## Rotas

### Books `/api/books`

| Método | Rota       | Descrição                                    |
| ------ | ---------- | -------------------------------------------- |
| GET    | `/`        | Listar livros (paginado, com busca e filtro) |
| GET    | `/all`     | Todos os livros (paginação automática)       |
| GET    | `/options` | Opções disponíveis (status, gêneros, etc)    |
| GET    | `/stats`   | Estatísticas computadas                      |
| GET    | `/:id`     | Detalhe de um livro                          |
| POST   | `/`        | Criar novo livro                             |
| PATCH  | `/:id`     | Atualizar livro                              |
| DELETE | `/:id`     | Arquivar livro                               |

### Entertainment `/api/entertainment`

| Método | Rota       | Descrição               |
| ------ | ---------- | ----------------------- |
| GET    | `/`        | Listar itens (paginado) |
| GET    | `/all`     | Todos os itens          |
| GET    | `/options` | Opções do banco         |
| GET    | `/:id`     | Detalhe do item         |
| POST   | `/`        | Criar novo item         |
| PATCH  | `/:id`     | Atualizar item          |
| DELETE | `/:id`     | Arquivar item           |

### Users `/api/users`

| Método | Rota   | Descrição                    |
| ------ | ------ | ---------------------------- |
| GET    | `/`    | Listar usuários do workspace |
| GET    | `/:id` | Detalhe do usuário           |

### Sistema

| Método | Rota      | Descrição                                    |
| ------ | --------- | -------------------------------------------- |
| GET    | `/`       | Informações da API (versão, domínios ativos) |
| GET    | `/health` | Health check                                 |

## Exemplos de Requisição

```bash
# Listar livros
curl http://localhost:3000/api/books

# Listar com filtro
curl "http://localhost:3000/api/books?status=Reading&search=Harry"

# Criar livro
curl -X POST http://localhost:3000/api/books \
  -H "Content-Type: application/json" \
  -d '{"name":"O Nome do Vento","author":["Patrick Rothfuss"],"status":"To be read"}'

# Listar entretenimento
curl http://localhost:3000/api/entertainment
```

## Banco de Dados

O sistema **não possui banco de dados próprio**. Todo o armazenamento é feito via **API do Notion**, que atua como CMS. Cada domínio utiliza um database separado no Notion, configurado via variáveis de ambiente.

### Estrutura do Database Books

O database do Notion deve conter as propriedades mapeadas pelo `mappers.js`:

| Propriedade           | Tipo no Notion | Descrição                     |
| --------------------- | -------------- | ----------------------------- |
| Name                  | title          | Título do livro               |
| Author                | multi_select   | Autores                       |
| Status                | select         | Status de leitura             |
| Total Pages           | number         | Total de páginas              |
| Currently on          | number         | Página atual                  |
| Was read in           | multi_select   | Ano(s) de leitura             |
| Start and End         | date           | Período de leitura            |
| Cover                 | files          | URL da capa                   |
| Type                  | multi_select   | Tipo (audiobook, kindle, etc) |
| Tags                  | multi_select   | Gêneros                       |
| Rate                  | select         | Avaliação                     |
| Book Series Name      | select         | Nome da série                 |
| I have a copy of this | checkbox       | Possui cópia física           |
| First published in    | select         | Ano de publicação             |
| Published by          | multi_select   | Editora                       |
| Quest                 | multi_select   | Metas/desafios                |
| Atlas                 | select         | Atlas literário               |
| Progress              | formula        | Progresso calculado           |

### Estrutura do Database Entertainment

| Propriedade       | Tipo no Notion | Descrição                         |
| ----------------- | -------------- | --------------------------------- |
| Name              | title          | Título                            |
| Status            | status         | Status (Completed, Watching, etc) |
| Progress          | rich_text      | Progresso textual                 |
| Rating            | select         | Avaliação                         |
| Type              | select         | Tipo (Movie, Series, Anime)       |
| Date              | date           | Data de início/fim                |
| Nacionalidade     | select         | País de origem                    |
| Studios/Streaming | multi_select   | Estúdios/streaming                |
| Genres/Tags       | multi_select   | Gêneros                           |
| Episodes seen     | number         | Episódios vistos                  |
| Episodes          | number         | Total de episódios                |
| Cover             | files          | URL da capa                       |
| Quest             | multi_select   | Metas/desafios                    |

## Autenticação

A API utiliza autenticação via **header `X-User-Id`** nas rotas de escrita (create/update/delete) do domínio de entretenimento. O ID do usuário é obtido via endpoint `/api/users` e armazenado no `localStorage` do frontend.

Rotas de leitura (GET) são públicas.

## Middlewares

| Middleware           | Descrição                        |
| -------------------- | -------------------------------- |
| `cors`               | Permite origens configuradas     |
| `express.json`       | Parse de JSON com limite de 10mb |
| `express.urlencoded` | Parse de URL-encoded             |
| Logger               | Log de requisições no console    |
| Error Handler        | Tratamento global de erros       |

## Tratamento de Erros

Classes de erro customizadas em `lib/errors.js`:

| Classe                | Status | Código                 |
| --------------------- | ------ | ---------------------- |
| `AppError`            | 500    | `INTERNAL_ERROR`       |
| `NotFoundError`       | 404    | `NOT_FOUND`            |
| `ValidationError`     | 400    | `VALIDATION_ERROR`     |
| `NotionError`         | 500    | `NOTION_ERROR`         |
| `AuthenticationError` | 401    | `AUTHENTICATION_ERROR` |
| `ForbiddenError`      | 403    | `FORBIDDEN`            |
| `RateLimitError`      | 429    | `RATE_LIMITED`         |

## Testes

Atualmente sem testes automatizados. Para testar manualmente:

```bash
npm run dev
curl http://localhost:3000/health
```

## Deploy

A API é deployada na **Vercel** como serverless function.

```bash
# 1. Conecte o repositório na Vercel
# 2. Adicione as variáveis de ambiente no painel da Vercel
# 3. O arquivo vercel.json já configura as rotas
```

**vercel.json**:

```json
{
  "version": 2,
  "builds": [{ "src": "server.js", "use": "@vercel/node" }],
  "routes": [
    { "src": "/api/(.*)", "dest": "/server.js" },
    { "src": "/health", "dest": "/server.js" },
    { "src": "/(.*)", "dest": "/server.js" }
  ]
}
```

## Melhorias Futuras

- [ ] Testes automatizados (unitários e integração)
- [x] Documentação de API → `docs/api-reference.md`
- [x] Guia de arquitetura → `docs/architecture.md`
- [ ] Paginação por page/number além de cursor
- [ ] Upload de imagens para CDN
- [ ] Cache distribuído (Redis)
- [ ] Logs estruturados (Winston/Pino)
- [ ] Webhooks para sincronização em tempo real
- [ ] Suporte a múltiplos usuários com permissões
- [ ] CLI para gerenciamento de domínios
