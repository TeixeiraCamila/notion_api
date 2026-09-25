# Notion API

Unified REST API that uses Notion as a headless CMS to manage books and entertainment. Each domain runs independently with its own credentials and Notion database.

## Tech Stack

- **Express 5**: Web framework
- **@notionhq/client**: Official Notion API client
- **NodeCache**: In-memory cache with TTL
- **Zod**: Input schema validation
- **CORS**: Cross-origin access control
- **dotenv**: Environment variable management

## Features

- Full CRUD for Books and Entertainment
- Cursor-based pagination
- Search by title and filter by status
- Smart caching with automatic invalidation
- Rate limiting and retry with backoff for the Notion API
- Dynamic options from the Notion schema
- Computed statistics for books
- Health check endpoint
- Decoupled domain architecture
- Access-code authentication with JWT sessions

## Architecture

The project follows a **decoupled domain** architecture. Each domain (books, entertainment) has its own Notion configuration and only exposes its routes when the matching environment variables are set.

```
server.js
└── lib/
    ├── client.js       # Notion client singleton + global cache
    ├── rateLimiter.js  # Token bucket per domain (3 req/s)
    ├── errors.js       # Standardized error classes
    └── domains/
        ├── factory.js        # Generic factory (service + controller + routes)
        ├── index.js          # Domain registry
        ├── books/            # Books domain
        │   ├── routes.js     # Routes (factory + /stats)
        │   ├── controller.js # Handlers (factory + getStats)
        │   ├── service.js    # CRUD (factory + extensions)
        │   ├── schema.js     # Zod schemas
        │   └── mappers.js    # Notion ↔ API mapping
        ├── entertainment/    # Entertainment domain
        │   └── ...           # Same structure (100% via factory)
        ├── auth/             # Auth domain (login + session)
        │   ├── routes.js     # POST /login, GET /me
        │   ├── controller.js # Handlers
        │   ├── service.js    # Credential check
        │   ├── schema.js     # Login Zod schema
        │   ├── middleware.js # requireAuth (Bearer token)
        │   └── token.js      # JWT sign/verify (HMAC)
        └── shared/
            ├── validation.js # Centralized formatZodError
            └── users.js      # Shared users domain
```

Each domain follows **Router → Controller → Service → Mapper**, with Zod validation at the controller layer. See `docs/architecture.md`.

## Folder Structure

```
/
├── server.js              # Entry point + global middlewares
├── lib/
│   ├── client.js          # Notion client + cache + rate limited call
│   ├── rateLimiter.js     # Token bucket per domain
│   ├── errors.js          # Error hierarchy + errorHandler
│   └── domains/
│       ├── factory.js     # Generic domain factory
│       ├── index.js       # Domain registry
│       ├── books/         # Books CRUD
│       │   ├── routes.js
│       │   ├── controller.js
│       │   ├── service.js
│       │   ├── schema.js
│       │   └── mappers.js
│       ├── entertainment/ # Entertainment CRUD
│       │   └── ...        # Same structure (100% via factory)
│       ├── auth/          # Auth domain (login + JWT session)
│       │   ├── routes.js
│       │   ├── controller.js
│       │   ├── service.js
│       │   ├── schema.js
│       │   ├── middleware.js
│       │   └── token.js
│       └── shared/
│           ├── validation.js # Centralized formatZodError
│           └── users.js      # Notion user lookups
├── .env.example           # Environment variable template
├── package.json
├── vercel.json            # Deploy configuration
└── README.md
```

## Installation

```bash
npm install
cp .env.example .env
# Edit .env with your Notion credentials
npm run dev
```

## Environment Variables

```env
NODE_ENV=development
PORT=3000

# Books database credentials (optional)
NOTION_BOOKS_API_KEY=secret_...
NOTION_BOOKS_DATABASE_ID=...

# Entertainment database credentials (optional)
NOTION_ENTERTAINMENT_API_KEY=secret_...
NOTION_ENTERTAINMENT_DATABASE_ID=...

# Auth (enables POST /api/auth/login and protects write routes)
AUTH_ACCESS_CODE=your-secret-code
AUTH_JWT_SECRET=long-random-key

# Additional CORS origins (comma separated)
CORS_ORIGINS=http://localhost:5173,http://localhost:5174
```

> Domains without credentials are skipped automatically.

## Scripts

| Command                           | Description                                    |
| --------------------------------- | ---------------------------------------------- |
| `npm run dev`                     | Starts server with hot reload (`node --watch`) |
| `npm start`                       | Starts server in production mode               |
| `npm run vercel-build`            | Build for Vercel deploy                        |
| `npm run lint` / `lint:fix`       | ESLint                                         |
| `npm run format` / `format:check` | Prettier                                       |

## Routes

### Books `/api/books`

| Method | Route      | Description                               |
| ------ | ---------- | ----------------------------------------- |
| GET    | `/`        | List books (paginated, search and filter) |
| GET    | `/all`     | All books (automatic pagination)          |
| GET    | `/options` | Available options (status, genres, etc.)  |
| GET    | `/stats`   | Computed statistics                       |
| GET    | `/:id`     | Book details                              |
| POST   | `/`        | Create book (requires auth)               |
| PATCH  | `/:id`     | Update book (requires auth)               |
| DELETE | `/:id`     | Archive book (requires auth)              |

### Entertainment `/api/entertainment`

| Method | Route         | Description            |
| ------ | ------------- | ---------------------- |
| GET    | `/`           | List items (paginated) |
| GET    | `/all`        | All items              |
| GET    | `/options`    | Database options       |
| GET    | `/:id`        | Item details           |
| POST   | `/`           | Create item            |
| PATCH  | `/:id`        | Update item            |
| PATCH  | `/:id/status` | Update item status     |
| DELETE | `/:id`        | Archive item           |

### Auth `/api/auth`

| Method | Route    | Description                                          |
| ------ | -------- | ---------------------------------------------------- |
| POST   | `/login` | Sign in with email/name + access code, returns a JWT |
| GET    | `/me`    | Current session identity (requires Bearer token)     |

### Users `/api/users`

| Method | Route  | Description          |
| ------ | ------ | -------------------- |
| GET    | `/`    | List workspace users |
| GET    | `/:id` | User details         |

### System

| Method | Route     | Description                        |
| ------ | --------- | ---------------------------------- |
| GET    | `/`       | API info (version, active domains) |
| GET    | `/health` | Health check                       |

## Request Examples

```bash
# List books
curl http://localhost:3000/api/books

# List with filter
curl "http://localhost:3000/api/books?status=Reading&search=Harry"

# Sign in
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","codigo":"your-secret-code"}'

# Create book (authenticated)
curl -X POST http://localhost:3000/api/books \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"name":"The Name of the Wind","author":["Patrick Rothfuss"],"status":"To be read"}'

# List entertainment
curl http://localhost:3000/api/entertainment
```

## Database

The system has **no database of its own**. Storage happens through the **Notion API**, which acts as the CMS. Each domain uses a separate Notion database, configured via environment variables.

### Books database structure

The Notion database must contain the properties mapped in `mappers.js`:

| Property              | Notion type  | Description                    |
| --------------------- | ------------ | ------------------------------ |
| Name                  | title        | Book title                     |
| Author                | multi_select | Authors                        |
| Status                | select       | Reading status                 |
| Total Pages           | number       | Total pages                    |
| Currently on          | number       | Current page                   |
| Was read in           | multi_select | Reading years                  |
| Start and End         | date         | Reading period                 |
| Cover                 | files        | Cover URL                      |
| Type                  | multi_select | Type (audiobook, kindle, etc.) |
| Tags                  | multi_select | Genres                         |
| Rate                  | select       | Rating                         |
| Book Series Name      | select       | Series name                    |
| I have a copy of this | checkbox     | Owns a physical copy           |
| First published in    | select       | Publication year               |
| Published by          | multi_select | Publisher                      |
| Quest                 | multi_select | Goals/challenges               |
| Atlas                 | select       | Literary atlas                 |
| Progress              | formula      | Computed progress              |

### Entertainment database structure

| Property          | Notion type  | Description                        |
| ----------------- | ------------ | ---------------------------------- |
| Name              | title        | Title                              |
| Status            | status       | Status (Completed, Watching, etc.) |
| Progress          | rich_text    | Textual progress                   |
| Rating            | select       | Rating                             |
| Type              | select       | Type (Movie, Series, Anime)        |
| Date              | date         | Start/end date                     |
| Nacionalidade     | select       | Country of origin                  |
| Studios/Streaming | multi_select | Studios/streaming                  |
| Genres/Tags       | multi_select | Genres                             |
| Episodes seen     | number       | Episodes watched                   |
| Episodes          | number       | Total episodes                     |
| Cover             | files        | Cover URL                          |
| Quest             | multi_select | Goals/challenges                   |

## Authentication

Sign in happens at `POST /api/auth/login`: the API matches the email (or name) against a real `person` user in the Notion workspace, then compares the submitted code with `AUTH_ACCESS_CODE` using a timing-safe comparison. On success it returns a signed JWT (30-day expiry, HMAC via node:crypto, no extra dependencies).

Write routes on the books domain (`POST`, `PATCH`, `DELETE`) require a valid `Authorization: Bearer <token>`. Read routes stay public. Guests and invalid tokens get a 401 `AUTHENTICATION_ERROR`.

Full flow and rationale live in `docs/auth.md`.

## Middlewares

| Middleware           | Description                           |
| -------------------- | ------------------------------------- |
| `cors`               | Allows configured origins             |
| `express.json`       | JSON parsing with 10mb limit          |
| `express.urlencoded` | URL-encoded parsing                   |
| Logger               | Request logging to console            |
| Error Handler        | Global error handling                 |
| `requireAuth`        | Bearer token validation (auth domain) |

## Error Handling

Custom error classes in `lib/errors.js`:

| Class                 | Status | Code                   |
| --------------------- | ------ | ---------------------- |
| `AppError`            | 500    | `INTERNAL_ERROR`       |
| `NotFoundError`       | 404    | `NOT_FOUND`            |
| `ValidationError`     | 400    | `VALIDATION_ERROR`     |
| `NotionError`         | 500    | `NOTION_ERROR`         |
| `AuthenticationError` | 401    | `AUTHENTICATION_ERROR` |
| `ForbiddenError`      | 403    | `FORBIDDEN`            |
| `RateLimitError`      | 429    | `RATE_LIMITED`         |

## Tests

No automated tests yet. For manual checks:

```bash
npm run dev
curl http://localhost:3000/health
```

## Deploy

The API deploys to **Vercel** as a serverless function.

```bash
# 1. Connect the repository on Vercel
# 2. Add the environment variables in the Vercel dashboard
# 3. vercel.json already configures the routes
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

## Roadmap

- [ ] Automated tests (unit and integration)
- [x] API documentation → `docs/api-reference.md`
- [x] Architecture guide → `docs/architecture.md`
- [x] Auth flow guide → `docs/auth.md`
- [ ] Page/number pagination alongside cursor
- [ ] Image upload to CDN
- [ ] Distributed cache (Redis)
- [ ] Structured logs (Winston/Pino)
- [ ] Webhooks for real-time sync
- [ ] Multi-user support with permissions
- [ ] CLI for domain management
