# Notion API

Unified REST API that uses Notion as a headless CMS to manage books, entertainment and personal finances. Each domain runs independently with its own credentials. Books and entertainment use one Notion database each; finances reads a page that holds its databases as children.

## Tech Stack

- **Express 5**: Web framework
- **@notionhq/client**: Official Notion API client
- **NodeCache**: In-memory cache with TTL
- **Zod**: Input schema validation
- **CORS**: Cross-origin access control
- **dotenv**: Environment variable management

## Features

- Full CRUD for Books and Entertainment
- Finance domain: expenses, incomes and transfers ledgers
- Card credit-limit tracking (`GET /api/finances/cartao`)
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
        ├── finances/         # Finance domain (multi-database)
        │   ├── routes.js     # Sub-routers + /cartao
        │   ├── controller.js # Factory controllers + getCartao
        │   ├── service.js    # Per-resource services + card logic
        │   ├── schema.js     # Zod schemas (5 resources)
        │   ├── mappers.js    # Notion ↔ API mapping (5 resources)
        │   └── discovery.js  # Child database discovery
        ├── auth/             # Auth domain (login + session)
        │   ├── routes.js     # POST /login, GET /me
        │   ├── controller.js # Handlers
        │   ├── service.js    # Credential check
        │   ├── schema.js     # Login Zod schema
        │   ├── middleware.js # require_auth (Bearer token)
        │   └── token.js      # JWT sign/verify (HMAC)
        └── shared/
            └── validation.js # Centralized formatZodError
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
│       ├── finances/      # Finances (multi-database)
│       │   ├── routes.js
│       │   ├── controller.js
│       │   ├── service.js
│       │   ├── schema.js
│       │   ├── mappers.js
│       │   └── discovery.js
│       ├── auth/          # Auth domain (login + JWT session)
│       │   ├── routes.js
│       │   ├── controller.js
│       │   ├── service.js
│       │   ├── schema.js
│       │   ├── middleware.js
│       │   └── token.js
│       └── shared/
│           └── validation.js # Centralized formatZodError
├── .env.example           # Environment variable template
├── scripts/
│   ├── notion_export.mjs  # Export any domain's database(s) to JSON
│   ├── finances_setup.mjs # Apply the finances Notion schema
│   └── finances_seed.mjs  # Demo accounts and purchases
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

# Finances credentials (optional). The database ID points to the ROOT PAGE:
# the child databases are discovered automatically.
NOTION_FINANCES_API_KEY=secret_...
NOTION_FINANCES_DATABASE_ID=...

# Auth (enables POST /api/auth/login and protects write routes)
AUTH_ACCESS_CODE=your-secret-code
AUTH_JWT_SECRET=long-random-key

# Additional CORS origins (comma separated)
CORS_ORIGINS=http://localhost:5173,http://localhost:5174
```

> Domains without credentials are skipped automatically.

## Scripts

| Command                           | Description                                                     |
| --------------------------------- | --------------------------------------------------------------- |
| `npm run dev`                     | Starts server with hot reload (`node --watch`)                  |
| `npm start`                       | Starts server in production mode                                |
| `npm run backup`                  | Exports configured Notion domains to timestamped JSON snapshots |
| `npm run vercel-build`            | Build for Vercel deploy                                         |
| `npm run lint` / `lint:fix`       | ESLint                                                          |
| `npm run format` / `format:check` | Prettier                                                        |

`npm run backup` saves one snapshot per configured Notion domain under
`lib/domains/<domain>/backup/`. The `auth` domain has no Notion database and is
not included. The individual exporter remains available with
`node scripts/notion_export.mjs <domain> [output.json]`.

## Routes

### Books `/api/books`

| Method | Route                 | Description                                                   |
| ------ | --------------------- | ------------------------------------------------------------- |
| GET    | `/`                   | List books (paginated, search and filter)                     |
| GET    | `/all`                | All books (automatic pagination)                              |
| GET    | `/options`            | Available options (status, genres, etc.)                      |
| GET    | `/stats`              | Computed statistics                                           |
| GET    | `/finished-this-year` | Books finished in a given year, plus stats for the whole year |
| GET    | `/:id`                | Book details                                                  |
| POST   | `/`                   | Create book (requires auth)                                   |
| PATCH  | `/:id`                | Update book (requires auth)                                   |
| DELETE | `/:id`                | Archive book (requires auth)                                  |

### Entertainment `/api/entertainment`

| Method | Route                 | Description                                        |
| ------ | --------------------- | -------------------------------------------------- |
| GET    | `/`                   | List items (paginated, search and filter)          |
| GET    | `/all`                | All items (automatic pagination)                   |
| GET    | `/options`            | Database options                                   |
| GET    | `/finished-this-year` | Items finished in a given year (offset pagination) |
| GET    | `/:id`                | Item details                                       |
| POST   | `/`                   | Create item (requires auth)                        |
| PATCH  | `/:id`                | Update item (requires auth)                        |
| PATCH  | `/:id/status`         | Update item status only (requires auth)            |
| DELETE | `/:id`                | Archive item (requires auth)                       |

### Auth `/api/auth`

| Method | Route    | Description                                      |
| ------ | -------- | ------------------------------------------------ |
| POST   | `/login` | Sign in with email + access code, returns a JWT  |
| GET    | `/me`    | Current session identity (requires Bearer token) |

### Finances `/api/finances`

The root returns an index of sub-resources. Accounts is read-only; the ledgers and categories support full CRUD. Write routes require auth.

| Method | Route                    | Description                                                               |
| ------ | ------------------------ | ------------------------------------------------------------------------- |
| GET    | `/`                      | Index of sub-resources                                                    |
| GET    | `/cartao`                | Card limit per card (`?mes=YYYY-MM`)                                      |
| GET    | `/expenses`              | List expenses (paginated, filters)                                        |
| GET    | `/expenses/all`          | All expenses                                                              |
| GET    | `/expenses/options`      | Expenses database options                                                 |
| GET    | `/expenses/ano/:ano`     | Expenses due in a year (no pagination)                                    |
| GET    | `/expenses/:id`          | Expense details                                                           |
| POST   | `/expenses`              | Create expense (requires auth)                                            |
| POST   | `/expenses/installments` | Create an installment purchase (requires auth)                            |
| PATCH  | `/expenses/:id`          | Update expense (requires auth)                                            |
| DELETE | `/expenses/:id`          | Archive expense (requires auth)                                           |
| GET    | `/incomes`               | List incomes (same sub-routes as expenses)                                |
| GET    | `/transfers`             | List transfers (same sub-routes as expenses)                              |
| GET    | `/accounts`              | List accounts (read-only)                                                 |
| GET    | `/accounts/:id`          | Account details                                                           |
| GET    | `/accounts/resumo`       | Monthly balance and income/expense totals (`?mes=YYYY-MM`, optional `id`) |
| GET    | `/categories`            | List categories                                                           |
| GET    | `/categories/:id`        | Category details                                                          |
| POST   | `/categories`            | Create category (requires auth)                                           |

`/accounts` returns the raw Notion data for every account (debit and credit): `tipo`, `limite`, `saldoInicial` and `saldo`, the `Balance` formula that Notion computes from rollups. `/cartao` is a derived view on top of it, calculated by the API and restricted to credit accounts. It answers "how much can I still spend": expenses on the card reduce `disponivel`, and a bank-to-card transfer (invoice payment) gives it back.

```
usado       = max(0, expenses on card − transfers received)
disponivel  = max(0, limite − usado)
faturaDoMes = expenses with paymentDate in the month (?mes=YYYY-MM)
```

Use `/accounts` to list and inspect accounts; use `/cartao` when the frontend needs a card's usable limit.
Use `/accounts/resumo?mes=YYYY-MM&id=...` for one account or omit `id` to get all accounts. Each result includes the closing balance and monthly expense/income totals; transfers affect the balance.

### System

| Method | Route     | Description                                                   |
| ------ | --------- | ------------------------------------------------------------- |
| GET    | `/`       | API info (version, active domains, base paths and sub-routes) |
| GET    | `/health` | Health check                                                  |

## Request Examples

```bash
# List books
curl http://localhost:3000/api/books

# List with filter
curl "http://localhost:3000/api/books?status=Reading&search=Harry"

# Filter by genre (comma-separated or repeated key, combined as OR)
curl "http://localhost:3000/api/books?genres=Fantasy,Horror"

# Books finished in 2026, with year-wide stats alongside the page
curl "http://localhost:3000/api/books/finished-this-year?year=2026&pageSize=10"

# Sign in
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","codigo":"your-secret-code"}'

# Create book (authenticated)
curl -X POST http://localhost:3000/api/books \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"title":"The Name of the Wind","author":["Patrick Rothfuss"],"status":"To be read"}'

# List entertainment
curl http://localhost:3000/api/entertainment

# Card status
curl http://localhost:3000/api/finances/cartao

# Create expense on the "Papi" card (authenticated)
curl -X POST http://localhost:3000/api/finances/expenses \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Supermarket","amount":250.50,"paymentDate":"2026-10-20","conta":"Papi"}'
```

## Database

The system has **no database of its own**. Storage happens through the **Notion API**, which acts as the CMS. Each domain uses a separate Notion database, configured via environment variables. Finances is the exception: `NOTION_FINANCES_DATABASE_ID` points to a page, and the API discovers the child databases by name on first use (`finances:databases` cache).

### Books database structure

The Notion database must contain the properties mapped in `mappers.js`:

| Property              | Notion type  | Description                    |
| --------------------- | ------------ | ------------------------------ |
| Name                  | title        | Book title                     |
| Author                | multi_select | Authors                        |
| Status                | select       | Reading status                 |
| Total Pages           | number       | Total pages                    |
| Currently Page        | number       | Current page                   |
| Was read in           | multi_select | Reading years                  |
| Start and End         | date         | Reading period                 |
| Cover                 | files        | Cover URL                      |
| Type                  | multi_select | Type (audiobook, kindle, etc.) |
| Genres                | multi_select | Genres                         |
| Rate                  | select       | Rating                         |
| Book Series Name      | select       | Series name                    |
| Volume                | number       | Volume number in the series    |
| I have a copy of this | checkbox     | Owns a physical copy           |
| First published in    | select       | Publication year               |
| Published by          | select       | Publisher                      |
| Atlas                 | select       | Literary atlas                 |
| Progress              | formula      | Computed progress              |

### Entertainment database structure

| Property          | Notion type  | Description                        |
| ----------------- | ------------ | ---------------------------------- |
| Name              | title        | Title                              |
| Status            | status       | Status (Completed, Watching, etc.) |
| Progress          | formula      | Computed progress                  |
| Obs               | rich_text    | Free text                          |
| Plot              | rich_text    | Synopsis / plot                    |
| Rating            | select       | Rating                             |
| Type              | select       | Type (Movie, Series, Anime)        |
| Date              | date         | Start/end date                     |
| Nacionalidade     | select       | Country of origin                  |
| Studios/Streaming | multi_select | Studios/streaming                  |
| Genres/Tags       | multi_select | Genres                             |
| Episodes seen     | number       | Episodes watched                   |
| Episodes          | number       | Total episodes                     |
| Cover             | files        | Cover URL                          |

### Finances database structure

Five child databases under the root page. Payment method is never stored: it comes from the account `Tipo` (Débito or Crédito), which keeps a single source of truth.

| Database   | Key fields                                                                                                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts   | `Account` (title), `Tipo` (Débito or Crédito), `Initial Amount`, `Limite`, `Dia Fechamento`, `Dia Vencimento`, `Balance` (formula)                                            |
| Expenses   | `Expense` (title), `Amount`, `Payment Date` (due date), `Date` (purchase date), `Account`, `Category`, `Compra` (installment self-relation), `N Parcela`, `Total de Parcelas` |
| Incomes    | `Income` (title), `Amount`, `Date`, `Accounts`                                                                                                                                |
| Transfers  | `Transactions` (title), `Amount`, `Date`, `From Account`, `To Account`                                                                                                        |
| Categories | `Category` (title), `Monthly Budget`                                                                                                                                          |

## Authentication

Sign in happens at `POST /api/auth/login`: the API matches the email against a real `person` user in the Notion workspace, then compares the submitted code with `AUTH_ACCESS_CODE` using a timing-safe comparison. On success it returns a signed JWT (30-day expiry, HMAC via node:crypto, no extra dependencies).

Write routes (`POST`, `PATCH`, `DELETE`) on books, entertainment and finances require a valid `Authorization: Bearer <token>`. Read routes stay public. Guests and invalid tokens get a 401 `AUTHENTICATION_ERROR`.

Full flow and rationale live in `docs/auth.md`.

## Middlewares

| Middleware           | Description                           |
| -------------------- | ------------------------------------- |
| `cors`               | Allows configured origins             |
| `express.json`       | JSON parsing with 10mb limit          |
| `express.urlencoded` | URL-encoded parsing                   |
| Logger               | Request logging to console            |
| Error Handler        | Global error handling                 |
| `require_auth`       | Bearer token validation (auth domain) |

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
