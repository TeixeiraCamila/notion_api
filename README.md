# Notion API Unificada

Backend Express para gerenciamento de **Books** e **Entertainment** usando Notion como CMS.

## Quick Start

```bash
npm install
npm run dev
```

Servidor: `http://localhost:3000`

## Estrutura

```
backend__final/
├── server.js
├── vercel.json
├── favicon.svg / .ico
├── lib/
│   ├── client.js          # Cliente Notion + cache
│   ├── errors.js          # Tratamento de erros
│   └── domains/
│       ├── index.js       # Registro de domínios
│       ├── books/         # CRUD de livros
│       │   ├── routes.js
│       │   ├── controller.js
│       │   ├── service.js
│       │   ├── mappers.js
│       │   └── schema.js
│       ├── entertainment/ # CRUD de entretenimento
│       │   ├── routes.js
│       │   ├── controller.js
│       │   ├── service.js
│       │   ├── mappers.js
│       │   └── schema.js
│       └── shared/
│           └── users.js   # Gerenciamento de usuários
└── .env
```

## Variáveis de Ambiente

```env
NOTION_BOOKS_API_KEY=secret_...
NOTION_BOOKS_DATABASE_ID=...
NOTION_ENTERTAINMENT_API_KEY=secret_...
NOTION_ENTERTAINMENT_DATABASE_ID=...
PORT=3000
NODE_ENV=development
```

## Endpoints - Books (`/api/books`)

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/books` | Listar livros |
| GET | `/api/books/:id` | Detalhe do livro |
| POST | `/api/books` | Criar livro |
| PATCH | `/api/books/:id` | Atualizar livro |
| DELETE | `/api/books/:id` | Deletar livro |

## Endpoints - Entertainment (`/api/entertainment`)

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/entertainment` | Listar entretenimento |
| GET | `/api/entertainment/:id` | Detalhe |
| POST | `/api/entertainment` | Criar |
| PATCH | `/api/entertainment/:id` | Atualizar |
| DELETE | `/api/entertainment/:id` | Deletar |

## Endpoints - Users (`/api/users`)

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/users` | Listar usuários |

## Endpoints - Sistema

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Info da API |
| GET | `/health` | Health check |

## Arquitetura

```
Request → routes.js → controller.js → service.js → Notion API
                ↓           ↓              ↓
            validation   mappers        cache
```

- **Routes**: Roteamento e validação de inputs (Zod schemas)
- **Controller**: Lógica de request/response
- **Service**: Regras de negócio e cache
- **Mappers**: Transformação de dados Notion ↔ API

## Deploy Vercel

1. Importar repositório na Vercel
2. Adicionar variáveis de ambiente
3. Deploy automático

## Tecnologias

- Express 5
- @notionhq/client
- NodeCache
- Zod (validação)
- Vercel (deploy)

## Licença

MIT