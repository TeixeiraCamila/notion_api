# Domínio Auth: autenticação por código de acesso + JWT

Documentação da feature de autenticação no `notion_api`: o que mudou, porquê, e como o domínio `auth` funciona por dentro. O fluxo no frontend está documentado em `book_journal/docs/auth-flow.md`.

---

## 1. Porquê foi implementada

Antes, **não existia autenticação nesta API**:

- Todas as rotas eram públicas, inclusive as de escrita (`POST/PATCH/DELETE /api/books`).
- O header `X-User-Id` descrito no `api-reference.md` nunca foi implementado no código.
- O front consumia `GET /api/users` e dava "login" comparando nome + email no navegador: qualquer visitante podia se passar pela dona, e o workspace inteiro era exposto ao client.

O objetivo era dar um login real **sem introduzir banco de dados próprio** (a premissa do projeto é "Notion como CMS"). Limitações que orientaram o desenho:

| Limitação                                                                     | Consequência                                                                |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Usuários do workspace (`notion.users.list`) não aceitam campos personalizados | Não dá pra guardar senha/código no registro do usuário                      |
| Vercel é serverless (cold start limpa memória)                                | Sessão em memória não serve; token **stateless** sim                        |
| Sem infra de email                                                            | Magic link fora do escopo                                                   |
| Uma única pessoa no workspace                                                 | Não faz sentido criar um database de usuários: um segredo no servidor basta |

Decisão final: **código de acesso no `.env`** (`AUTH_ACCESS_CODE`) + **rota de login** (`POST /api/auth/login`) que valida contra um usuário real do workspace e emite **JWT HS256**.

---

## 2. Estrutura do domínio

```
lib/domains/auth/
├── token.js        # assina/verifica JWT (HMAC node:crypto)
├── middleware.js   # requireAuth: exige Bearer token
├── schema.js       # Zod do corpo do login
├── service.js      # valida email/nome contra o Notion + código timing-safe
├── controller.js   # handlers login e me (sem try/catch)
└── routes.js       # POST /login, GET /me
```

Segue o padrão Router → Controller → Service → Schema usado nos outros domínios, mas **sem factory** (o domínio tem só duas rotas, não um CRUD em database Notion).

---

## 3. Passo a passo de cada peça

### 3.1 `token.js`: JWT com node:crypto (zero dependências)

- Assina **HS256** usando `crypto.createHmac('sha256', secret)`.
- `signToken(payload)` → `header.body.signature`, com `iat` e `exp` fixos em **30 dias**.
- `verifyToken(token)`:
  1. espera exatamente 3 partes;
  2. recalcula a assinatura esperada e compara com `crypto.timingSafeEqual` (imune a timing attack);
  3. checa `exp`.
- O segredo sai de `AUTH_JWT_SECRET`. Sem ela, tanto assinar quanto verificar lançam `AuthenticationError`.

**Porquê HMAC/stateless:** em serverless, o Node.js da função pode morrer e renascer a cada request. Um mapa de "tokens válidos" em memória se perderia no cold start; o JWT carrega a própria prova de validade.

### 3.2 `middleware.js`: `requireAuth`

- Lê `Authorization: Bearer <token>`.
- Ausente → `new AuthenticationError('Autenticação necessária')` (401).
- `verifyToken` com sucesso → grava o payload em `req.user` e segue.
- Erro de verificação → propaga para o `errorHandler` global (401 com mensagem do token: inválido/vencido).

É o complemento do `errorHandler` já existente: o erro é uma `AuthenticationError`, então a resposta sai padronizada `{ error, message, code: 'AUTHENTICATION_ERROR' }`.

### 3.3 `schema.js`: entrada válida antes de tocar o Notion

```js
{ name?: string, email?: string (email), codigo: string (min 1) }
.refine(data => data.name || data.email)
```

- `codigo` é obrigatório.
- Basta `name` **ou** `email`; o email é o identificador robusto no workspace.
- Falha → 400 com `formatZodError` (mesmo formato dos outros domínios).

### 3.4 `service.js`: o coração da checagem

`login({ name, email, codigo })`:

1. `getUserClient()`: cliente Notion dos usuários (fallback books → entertainment), igual ao da rota `/api/users`.
2. `limitedClientCall(getUsersDomain(), () => notion.users.list({ page_size: 100 }))`: passa pelo rate limiter **no mesmo domínio** que alimenta `/api/users`, para não furar o token bucket da integração (3 req/s).
3. `results.find(...)`: busca um usuário do tipo **`person`** cujo `person.email` (ou `name`) bata com o enviado. **Bots (`type: 'bot'`) são ignorados**: eles aparecem na listagem (ex.: "all about the book", "Notion MCP") e não podem entrar.
4. Não achou → `AuthenticationError('Esse email não está no arquivo.')`.
5. Compara `codigo` com `AUTH_ACCESS_CODE` via `textMatches` (`timingSafeEqual` em buffers: evita medir a resposta por prefixo).
6. Errado ou env não configurada → `AuthenticationError('O código não confere.')`.
7. Acertou → monta `user = { id, name, email, avatar_url, nivel: 'dona' }` e `signToken({ sub, name, nivel })`.
8. Retorna `{ token, user }`.

**Porquê:** a identidade vem de dados que o Notion já possui (real, verificada), o segredo fica só no servidor (`AUTH_ACCESS_CODE`), e o valor que cruza a rede é o token.

### 3.5 `controller.js`

- `handleLogin`: `loginSchema.safeParse(req.body)`; se inválido, 400. Senão, `res.json(await login(...))`. **Sem try/catch**: Express 5 delega rejeições ao `errorHandler`.
- `handleMe`: devolve `{ user: { id, name, nivel } }` a partir do `req.user` já validado pelo `requireAuth`.

### 3.6 `routes.js`

```js
router.post('/login', handleLogin);
router.get('/me', requireAuth, handleMe);
```

### 3.7 Registro: `server.js` e `lib/domains/index.js`

- `server.js`: monta `/api/auth` **somente se** `AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET` existirem: mesma convenção de "domínio ativo só com env válida" usada nos demais.
- `lib/domains/index.js`: adiciona `{ name: 'auth', requiredEnvVars: ['AUTH_ACCESS_CODE', 'AUTH_JWT_SECRET'] }`; o domínio aparece na resposta da rota raiz (`getDomainsInfo()`).

### 3.8 Proteção das escritas: `lib/domains/books/routes.js`

```js
router.post('/', requireAuth, controller.create);
router.patch('/:id', requireAuth, controller.update);
router.delete('/:id', requireAuth, controller.remove);
```

Somente as rotas que **mudam** o acervo pedem sessão. As leituras (`GET`) continuam públicas: o diário é compartilhado e o rate limiter/cache já protegem o Notion.

**Ponto de atenção:** como o middleware roda na instância do `requireAuth` do domínio books, ele também vale para o domínio entertainment se/quando replicado (basta aplicar nas rotas de escrita).

### 3.9 Env vars

```
AUTH_ACCESS_CODE=<AUTH_ACCESS_CODE>
AUTH_JWT_SECRET=<AUTH_JWT_SECRET>
```

- `.env.example` documenta as duas (para montar do zero).
- `.env` local é gitignored (não entra no commit).
- No Vercel: adicionar ambas no painel do projeto da API.

---

## 4. Contrato da API

### `POST /api/auth/login` → `200`

```json
// body
{ "email": "teixeira0101camila@gmail.com", "codigo": "<AUTH_ACCESS_CODE>" }
// também aceita { "name": "Teixeira", "codigo": "..." }
```

```json
// response 200
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "5bdc34cd-3ac8-4786-9c30-80eb258f5fa0",
    "name": "Teixeira",
    "email": "teixeira0101camila@gmail.com",
    "avatar_url": "https://...",
    "nivel": "dona"
  }
}
```

### Erros

| Status | Corpo (`message`)                                            | Quando                                           |
| ------ | ------------------------------------------------------------ | ------------------------------------------------ |
| 400    | "Informe o nome ou o email." / "Informe o código de acesso." | Zod                                              |
| 401    | "Esse email não está no arquivo."                            | email/nome não corresponde a um `person`         |
| 401    | "O código não confere."                                      | código errado ou `AUTH_ACCESS_CODE` ausente      |
| 500    | variado                                                      | sem cliente Notion disponível / erro de servidor |

### `GET /api/auth/me` → `200`

Requer `Authorization: Bearer <token>`. Devolve `{ user: { id, name, nivel } }`. `401` se o token faltar, for inválido ou tiver expirado.

---

## 5. Testes e verificação

Teste manual rápido de ponta a ponta:

```bash
# 1. Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"teixeira0101camila@gmail.com","codigo":"<AUTH_ACCESS_CODE>"}'
# → { token, user }

# 2. /me (usa o token da resposta)
curl http://localhost:3000/api/auth/me -H "Authorization: Bearer <token>"
# → { user: { id, name, nivel } }

# 3. Escrita sem token → 401
curl -X DELETE http://localhost:3000/api/books/qualquer-id
# → 401 Autenticação necessária

# 4. Escrita com token → passa para o service
curl -X POST http://localhost:3000/api/books \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"name":"...","author":["..."]}'
```

Teste unitário do token (já validado durante a implementação):

```js
signToken({ sub, name, nivel }); // → token de 3 partes
verifyToken(token); // → payload com sub/name/nivel/iat/exp
verifyToken(token + 'x'); // → "Token inválido" (timing-safe)
```

---

## 6. O que isso resolve (e o que fica de fora)

| Ameaça                                       | Status                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------- |
| Escrita sem login                            | Resolvido: 401 sem Bearer                                                          |
| Login burlado pelo devtools                  | Resolvido: checagem no servidor                                                    |
| Código lido no bundle                        | Resolvido: segredo só no `.env`                                                    |
| Force brute sobre o código                   | Parcial: comparação timing-safe, mas sem rate limit de tentativas de login ainda   |
| Token roubado do `localStorage` do navegador | **Não resolve** (ataque do lado client; mitigação seria cookie HTTP-only com CSRF) |
| Fazer o `GET /api/users` expor o workspace   | Continua: o endpoint permanece público por decisão de escopo                       |

## 7. Próximos passos sugeridos

- Middleware de rate limit específico para `POST /api/auth/login` (frustrar força bruta).
- Aplicar `requireAuth` também nas escritas do domínio `entertainment` (hoje `no-sleep-land` não usa auth).
- Rotacionar `AUTH_ACCESS_CODE`/`AUTH_JWT_SECRET` periodicamente.
- Guard no boot do front usando `GET /api/auth/me` para não confiar só no `localStorage`.
