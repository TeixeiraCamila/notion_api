# Notion API Unificada

Backend unificado para books e entertainment usando Notion.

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
├── lib/
│   ├── client.js
│   ├── errors.js
│   └── domains/
│       ├── index.js
│       ├── books/
│       ├── entertainment/
│       └── shared/users.js
└── .env
```

## Variáveis de Ambiente

```env
NOTION_BOOKS_API_KEY=secret_...
NOTION_BOOKS_DATABASE_ID=...
NOTION_ENTERTAINMENT_API_KEY=secret_...
NOTION_ENTERTAINMENT_DATABASE_ID=...
CORS_ORIGINS=http://localhost:5173
```

## Endpoints

| Domínio | Rotas |
|---------|-------|
| Books | `/api/books/*` |
| Entertainment | `/api/entertainment/*` |
| Users | `/api/users/*` |

## Deploy Vercel

1. Importar repositório na Vercel
2. Adicionar variáveis de ambiente
3. Deploy automático

## Licença

MIT