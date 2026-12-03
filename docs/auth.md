# Domínio Auth: autenticação por código de acesso + JWT

Documentação da feature de autenticação no `notion_api`: o que mudou, porquê, e como o domínio `auth` funciona por dentro. O consumo no frontend está documentado em `book_journal/docs/API.md` (seção Autenticação) e `book_journal/docs/SECURITY.md`.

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
├── middleware.js   # require_auth: exige Bearer token
├── schema.js       # Zod do corpo do login
├── service.js      # valida email contra o Notion + código timing-safe
├── controller.js   # handlers login e me (sem try/catch)
└── routes.js       # POST /login, GET /me
```

Segue o padrão Router → Controller → Service → Schema usado nos outros domínios, mas **sem factory** (o domínio tem só duas rotas, não um CRUD em database Notion).

---

## 3. Passo a passo de cada peça

### 3.1 `token.js`: JWT com node:crypto (zero dependências)

- Assina **HS256** usando `crypto.createHmac('sha256', secret)`.
- `sign_token(payload)` → `header.body.signature`, com `iat` e `exp` fixos em **30 dias**.
- `verify_token(token)`:
  1. espera exatamente 3 partes;
  2. recalcula a assinatura esperada e compara com `crypto.timingSafeEqual` (imune a timing attack);
  3. checa `exp`.
- O segredo sai de `AUTH_JWT_SECRET`. Sem ela, tanto assinar quanto verificar lançam `AuthenticationError`.

**Porquê HMAC/stateless:** em serverless, o Node.js da função pode morrer e renascer a cada request. Um mapa de "tokens válidos" em memória se perderia no cold start; o JWT carrega a própria prova de validade.

### 3.2 `middleware.js`: `require_auth`

- Lê `Authorization: Bearer <token>`.
- Ausente → `new AuthenticationError('Autenticação necessária')` (401).
- `verify_token` com sucesso → grava o payload em `req.user` e segue.
- Erro de verificação → propaga para o `error_handler` global (401 com mensagem do token: inválido/vencido).

É o complemento do `error_handler` já existente: o erro é uma `AuthenticationError`, então a resposta sai padronizada `{ error, message, code: 'AUTHENTICATION_ERROR' }`.

### 3.3 `schema.js`: entrada válida antes de tocar o Notion

```js
{ email: string (email, obrigatório), codigo: string (min 1, obrigatório) }
```

- **Os dois campos são obrigatórios.** A credencial é email + código, sem alternativa por nome.
- O `error` de cada campo cobre ausência e tipo errado num parâmetro só (Zod 4 unificou `required_error`/`invalid_type_error`); sem ele o Zod responde `Invalid input: expected string` em inglês.
- Falha → 400 com `format_zod_error` (mesmo formato dos outros domínios).

### 3.4 `service.js`: o coração da checagem

`login({ email, codigo })`:

1. Compara `codigo` com `AUTH_ACCESS_CODE` via `text_matches` (`timingSafeEqual` em buffers: evita medir a resposta por prefixo). Errado ou env não configurada → `AuthenticationError('O código não confere.')`. **Antes de qualquer consulta ao Notion**, para a resposta não confirmar quais emails existem.
2. `get_user_client()`: cliente Notion dos usuários (fallback books → entertainment).
3. `limited_client_call(get_users_domain(), () => notion.users.list({ page_size: 100 }))`: passa pelo rate limiter **no mesmo domínio** que alimenta o client, para não furar o token bucket da integração (3 req/s).
4. `results.find(...)`: busca um usuário do tipo **`person`** cujo `person.email` bata com o enviado. **Bots (`type: 'bot'`) são ignorados**: eles aparecem na listagem (ex.: "all about the book", "Notion MCP") e não podem entrar.
5. Não achou → `AuthenticationError('Esse email não está no arquivo.')`.
6. Acertou → monta `user = { id, name, email, avatar_url, nivel: 'dona' }` e `sign_token({ sub, name, nivel })`.
7. Retorna `{ token, user }`.

**Porquê:** a identidade vem de dados que o Notion já possui (real, verificada), o segredo fica só no servidor (`AUTH_ACCESS_CODE`), e o valor que cruza a rede é o token. O front não recebe a lista de usuários: manda `{ email, codigo }` e recebe o token.

### 3.5 `controller.js`

- `handle_login`: `login_schema.safeParse(req.body)`; se inválido, 400. Senão, `res.json(await login(...))`. **Sem try/catch**: Express 5 delega rejeições ao `error_handler`.
- `handle_me`: devolve `{ user: { id, name, nivel } }` a partir do `req.user` já validado pelo `require_auth`.

### 3.6 `routes.js`

```js
router.post('/login', handle_login);
router.get('/me', require_auth, handle_me);
```

### 3.7 Registro: `server.js` e `lib/domains/index.js`

- `server.js`: monta `/api/auth` **somente se** `AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET` existirem: mesma convenção de "domínio ativo só com env válida" usada nos demais.
- `lib/domains/index.js`: **não** registra o domínio `auth`; ele fica fora de `get_domains_info()` de propósito, então não aparece na rota raiz nem no 404. As rotas de `auth` continuam montadas pelo `server.js`.

### 3.8 Proteção das escritas

Somente as rotas que **mudam** o acervo pedem sessão. As leituras (`GET`) continuam públicas: o diário é compartilhado e o rate limiter/cache já protegem o Notion.

A proteção entra pela factory, e não reescrevendo as rotas depois dela:

```js
// lib/domains/books/routes.js e lib/domains/entertainment/routes.js
const router = create_domain_routes(controller, {
  extra_get_routes: { '/stats': controller.get_stats },
  write_middlewares: [require_auth],
});
```

O `require_auth` é importado por cada domínio — não é uma instância compartilhada, então replicar a proteção em `entertainment` é repetir a configuração acima. A história de como a de `books` ficou sem rodar está na seção 8.1; a de `entertainment`, na 8.2.

### 3.9 Env vars

```
AUTH_ACCESS_CODE=<segredo: gerado por openssl rand -base64 24>
AUTH_JWT_SECRET=<segredo: gerado por openssl rand -base64 32>
```

- Os valores reais **nunca** entram no repositório. Este bloco é só a forma; `.env.example` traz a mesma estrutura com placeholders.
- `.env` é gitignored (`.gitignore:5`), então o arquivo local não entra no commit.
- No Vercel: adicionar ambas no painel do projeto da API.
- **Rotacione os dois** se qualquer um deles já tiver sido commitado, publicado ou compartilhado. `AUTH_JWT_SECRET` compromise permite forjar token de qualquer pessoa sem conhecer o código de acesso.

---

## 4. Contrato da API

### `POST /api/auth/login` → `200`

```json
// body
{ "email": "teixeira0101camila@gmail.com", "codigo": "<AUTH_ACCESS_CODE>" }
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

| Status | Corpo (`message`)                                  | Quando                                           |
| ------ | -------------------------------------------------- | ------------------------------------------------ |
| 400    | "Informe o email." / "Informe o código de acesso." | Zod                                              |
| 401    | "Esse email não está no arquivo."                  | email não corresponde a um `person`              |
| 401    | "O código não confere."                            | código errado ou `AUTH_ACCESS_CODE` ausente      |
| 500    | variado                                            | sem cliente Notion disponível / erro de servidor |

### `GET /api/auth/me` → `200`

Requer `Authorization: Bearer <token>`. Devolve `{ user: { id, name, nivel } }`. `401` se o token faltar, for inválido ou tiver expirado.

---

## 5. Testes e verificação

Teste manual rápido de ponta a ponta:

```bash
# 1. Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"<seu-email>","codigo":"<AUTH_ACCESS_CODE>"}'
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
sign_token({ sub, name, nivel }); // → token de 3 partes
verify_token(token); // → payload com sub/name/nivel/iat/exp
verify_token(token + 'x'); // → "Token inválido" (timing-safe)
```

---

## 6. O que isso resolve (e o que fica de fora)

| Ameaça                                       | Status                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Escrita sem login                            | Resolvido: 401 sem Bearer                                                                    |
| Login burlado pelo devtools                  | Resolvido: checagem no servidor                                                              |
| Código lido no bundle                        | Resolvido: segredo só no `.env`                                                              |
| Force brute sobre o código                   | Parcial: comparação timing-safe, mas sem rate limit de tentativas de login ainda             |
| Token roubado do `localStorage` do navegador | Parcial: sem cookie HTTP-only ainda, mas o XSS que facilitava a leitura foi corrigido (§8.5) |
| Enumeração de emails do workspace            | Resolvido: o código é conferido antes de procurar o usuário                                  |
| Exposição de emails do workspace             | Resolvido: `GET /api/users` foi removido; o login valida o email no servidor                 |
| Segredos publicados no repositório           | Resolvido no arquivo; **rotacionar `AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET`** (§8.6)           |

## 7. Próximos passos sugeridos

- **Rotacionar `AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET`** — os dois foram publicados no histórico do git (§8.6). Prioridade máxima.
- Middleware de rate limit específico para `POST /api/auth/login` (frustrar força bruta).
- Sessão em cookie HTTP-only com CSRF, para tirar o token do alcance do JavaScript.
- Escapar dado renderizado por padrão no `no_sleep_land`: hoje a proteção depende de lembrar de chamar `escape_html` em cada campo novo.

---

## 8. Extensão para `entertainment` e `no_sleep_land`

Concluído depois da primeira versão deste documento.

### 8.1 O `require_auth` de `books` não rodava

`books/routes.js` registrava as escritas **depois** de `create_domain_routes`:

```js
const router = create_domain_routes(controller, { '/stats': controller.get_stats });
router.post('/', require_auth, controller.create); // inalcançável
```

O Express casa a **primeira** camada registrada no path, e a factory já tinha registrado `POST /`, `PATCH /:id` e `DELETE /:id` sem middleware. A proteção virava código morto: `POST /api/books` sem token caía direto na validação do Zod (`400`) em vez de receber `401`.

Correção: a factory passou a aceitar `write_middlewares`, aplicados no momento do registro.

```js
const router = create_domain_routes(controller, {
  extra_get_routes: { '/stats': controller.get_stats },
  write_middlewares: [require_auth],
});
```

**Regra:** middleware de rota se define na factory. Reescrever `router.post(...)` depois dela não tem efeito.

### 8.2 Escritas de `entertainment` protegidas

O `no_sleep_land` só escrevia com o header `X-User-Id`, que o backend nunca leu. As quatro escritas agora exigem sessão:

| Rota                                  | Sem token |
| ------------------------------------- | --------- |
| `POST /api/entertainment`             | 401       |
| `PATCH /api/entertainment/:id`        | 401       |
| `PATCH /api/entertainment/:id/status` | 401       |
| `DELETE /api/entertainment/:id`       | 401       |

Os `GET` (`/`, `/all`, `/options`, `/:id`) continuam públicos.

### 8.3 Ordem das checagens no login

O código é validado **antes** de procurar o usuário no workspace. Na ordem antiga, email inexistente respondia `"Esse email não está no arquivo."` e email existente respondia `"O código não confere."` — o par permitia enumerar quem tem acesso ao workspace sem nunca saber o código. As duas mensagens continuam distintas, porque só importam para quem já provou conhecer o segredo.

### 8.4 Stack trace fora da resposta

`error_handler` devolvia `err.stack` no corpo JSON em desenvolvimento. A pilha foi para o log do servidor (`console.error`), e a resposta ficou com `error`, `message` e `code`.

### 8.5 Por que o XSS do front era problema da auth

A tabela da seção 6 marca "token roubado do `localStorage`" como **não resolvido**, e continua sendo: a correção de raiz é cookie HTTP-only com CSRF, fora do desenho atual. O que mudou foi o caminho mais provável até o token.

O `no_sleep_land` monta as views em template literals injetados por `innerHTML` (`src/pages/detail.js:27`). Em `src/views/detail.js`, quase todo campo passa por `escape_html` — menos `studios` e `tags`, interpolados crus:

```js
${item.studios.join(", ")}  // sem escape_html
```

`.join()` só concatena com vírgula, não escapa. Um valor de plataforma como `<img src=x onerror=...>` virava nó executável no navegador de quem abrisse a página, e como o token vive no `localStorage`, o script lia a sessão e chamava as escritas autenticadas em nome de quem estivesse logado.

Não era hipótese distante: `studios` e `tags` são campos de escrita do CMS, e o Notion é caminho de escrita **sem passar pela API** — dá para editar a database pela interface do Notion, onde não há `require_auth` nem validação de Zod. Como o app é público para leitura, qualquer visitante executava o que estivesse nesses campos.

A correção foi aplicar `escape_html` no resultado do `join`, mantendo o padrão das outras linhas da view:

```js
${escape_html(item.studios.join(", "))}
${escape_html(item.tags.join(", "))}
```

**O limite do que a auth garante:** o XSS era um buraco no _client_, e nenhuma validação de token no servidor o fecha. Escapar dado renderizado é requisito do front, não complemento da auth. O que a autenticação faz é conter o estrago — mesmo com script rodando, quem não tem token continua receendo `401` nas escritas, e `AUTH_ACCESS_CODE` permanece inacessível ao navegador.

### 8.6 Segredos em arquivo versionado

`AUTH_ACCESS_CODE` e `AUTH_JWT_SECRET` reais estavam escritos neste arquivo, que é rastreado pelo git, e entraram no commit `ab417c5` de um repositório público. foram redigidos aqui, mas continuam no histórico: os dois precisam ser rotacionados, e o ideal é reescrever o histórico.

O efeito de cada um vazar é diferente:

| Segredo vazado     | O que o atacante ganha                                                                 |
| ------------------ | -------------------------------------------------------------------------------------- |
| `AUTH_ACCESS_CODE` | Faz login direto e obtém token: acesso total às escritas                               |
| `AUTH_JWT_SECRET`  | Forja token para **qualquer** `sub`, sem passar pelo login nem pela consulta ao Notion |

O `AUTH_JWT_SECRET` é o mais grave: como a verificação é HMAC, de posse dele o atacante monta `header.payload.assinatura` com o `sub` que quiser, e o backend aceita como sessão válida. Rotacionar só o código de acesso não fecha isso.
