# Notion API

REST API para gerenciar Books e Entertainment usando Notion como CMS.

## Tecnologias

- **Express 5** - Framework web
- **@notionhq/client** - Cliente oficial Notion API
- **NodeCache** - Cache em memória
- **Zod** - Validação de schemas
- **CORS** - Cross-origin requests

## Quick Start

```bash
npm install
npm run dev
```

API disponível em `http://localhost:3000`

## Variáveis de Ambiente

```env
NOTION_BOOKS_API_KEY=secret_...
NOTION_BOOKS_DATABASE_ID=...
NOTION_ENTERTAINMENT_API_KEY=secret_...
NOTION_ENTERTAINMENT_DATABASE_ID=...
PORT=3000
NODE_ENV=development
```

## Endpoints

### Books `/api/books`

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Listar livros |
| GET | `/all` | Todos os livros |
| GET | `/options` | Opções do banco |
| GET | `/:id` | Detalhe |
| GET | `/:id/content` | Conteúdo |
| POST | `/` | Criar |
| POST | `/:id/content` | Adicionar conteúdo |
| PATCH | `/:id` | Atualizar |
| PATCH | `/:id/content` | Substituir conteúdo |
| DELETE | `/:id` | Arquivar |

### Entertainment `/api/entertainment`

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Listar |
| GET | `/all` | Todos |
| GET | `/options` | Opções do banco |
| GET | `/:id` | Detalhe |
| POST | `/` | Criar |
| PATCH | `/:id` | Atualizar |
| DELETE | `/:id` | Arquivar |

### Users `/api/users`

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Listar |
| GET | `/:id` | Detalhe |

### Sistema

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Info API |
| GET | `/health` | Health check |

## Estrutura

```
lib/
├── client.js         # Cliente Notion + cache
└── domains/
    ├── index.js     # Registro de domínios
    ├── books/       # CRUD livros
    ├── entertainment/ # CRUD entretenimento
    └── shared/users.js
```

## Deploy (Vercel)

1. Importar repositório
2. Adicionar variáveis de ambiente
3. Deploy automático