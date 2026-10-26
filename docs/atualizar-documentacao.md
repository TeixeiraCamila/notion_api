# Atualizar a documentação quando a API muda

Checklist de **quais arquivos atualizar** quando o backend (`notion_api`) muda.
Vale para rota nova/removida, campo de DTO, filtro, formato de erro, auth ou
env var. Mudança de comportamento sem atualizar a documentação deixa a tarefa
incompleta.

**Fonte da verdade do contrato:** `notion_api/docs/api-reference.md`. Todos os
outros documentos espelham esse contrato — se divergirem, o `api-reference.md`
manda (e, num consumo pontual, o `docs/API.md` do frontend é quem descreve o
lado do consumidor).

---

## 1. Arquivos por repositório

### `notion_api` (backend)

| Arquivo                                   | O que documenta                                                    | Quando mexer                                  |
| ----------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------- |
| `docs/api-reference.md`                   | Contrato completo: rotas, query params, payloads, envelopes, erros | **Sempre** que rota/campo/envelope/erro mudar |
| `README.md`                               | Tabelas de rotas, exemplos de request, env vars (inglês)           | Rota nova/removida, env var nova              |
| `docs/auth.md`                            | Fluxo de login, JWT, `require_auth`, histórico                     | Mudança em auth/token/sessão                  |
| `docs/architecture.md`                    | Camadas Router → Controller → Service → Mapper                     | Mudança de estrutura/padrão                   |
| `docs/rate-limit-notion.md`               | Rate limiter, cache, filas                                         | Mudança de limite/TTL/cache                   |
| `docs/otimizacoes.md` · `docs/roadmap.md` | Otimizações e pendências                                           | Item concluído/criado                         |
| `AGENTS.md`                               | Convenções, gotchas, arquivos-chave                                | Nova gotcha, nova rota crítica, env nova      |
| `.env.example`                            | Variáveis que o projeto exige                                      | Env var nova (é a fonte da verdade)           |

### Frontends (só o que consomem)

| Arquivo                     | book_journal                  | dashboard__journal               | no_sleep_land                | sobrevivendo_ao_mes          |
| --------------------------- | ----------------------------- | -------------------------------- | ---------------------------- | ---------------------------- |
| Contrato consumido          | `docs/API.md`                 | `README.md` (Data layer + Notes) | `docs/API.md` (§1–§5)        | `docs/API.md` (§1–§5)        |
| Lista de endpoints (inglês) | `README.md` (API Consumption) | —                                | `README.md` (Endpoints)      | `README.md` (API consumed)   |
| Consumo/resumo              | `AGENTS.md` (Consumo de API)  | `AGENTS.md` (Consumo de API)     | `AGENTS.md` (Consumo de API) | `AGENTS.md` (Consumo de API) |
| DTO/schema de dado          | `docs/DATABASE.md`            | —                                | `docs/DATABASE.md`           | `docs/DATABASE.md`           |
| Auth/sessão                 | `docs/SECURITY.md`            | —                                | `docs/SECURITY.md`           | `docs/SECURITY.md`           |

`dashboard__journal` é read-only: não tem `docs/API.md`; a tabela de hooks do
`README.md` faz o papel de lista de endpoints. Nenhum frontend altera contrato
sem mudar também o arquivo que consome a rota (`src/services/api.ts`,
`src/api/*`, `src/services/api.js`) — mas isso é mudança de **código**, fora do
escopo deste checklist.

### Workspace (raiz, fora dos 5 repositórios)

- `README.md` (raiz): diagrama de rotas, linha "Domínios", "Consome ..." de cada
  frontend e índice de documentação.
- `KANBAN.md` (raiz): auditoria de URLs e itens removidos.

---

## 2. Checklist por tipo de mudança

### Rota nova

- [ ] `docs/api-reference.md`: seção da rota com method, path, auth, query/body,
      response e erros.
- [ ] `README.md`: linha na tabela do domínio correspondente.
- [ ] Frontend que passa a consumir: `docs/API.md` (tabela §1 + contrato),
      `README.md` (lista de endpoints) e `AGENTS.md` (Consumo de API).
- [ ] `AGENTS.md` do backend, se a rota mudar um gotcha conhecido.

### Rota removida/renomeada

- [ ] Remover das três listas acima **e** registrar a remoção no doc do frontend
      que a consumia (padrão: "Endpoints que não existem mais", em
      `no_sleep_land/docs/API.md`).
- [ ] `README.md` da raiz (diagrama e linhas de consumo).
- [ ] Nunca deixar a rota citada como existente: chamada cai no 404 global com
      `availableRoutes`.

### Campo novo/removido em DTO

- [ ] `docs/api-reference.md`: exemplo JSON + tabela de campos do POST/PATCH.
- [ ] `docs/DATABASE.md` do frontend que renderiza o campo.
- [ ] `docs/API.md` do frontend (payload/response) e tipos em `src/types`.

### Filtro/query param nova

- [ ] `docs/api-reference.md`: tabela de Query Parameters + um `curl` de exemplo.
- [ ] `README.md` (request examples, quando for exemplo relevante).
- [ ] `docs/API.md` do frontend (linha de Query).

### Envelope ou formato de erro mudando

- [ ] `docs/api-reference.md` (seção "Formatação de Erros" + exemplo da rota).
- [ ] `docs/API.md` de todos os frontends: envelopes variam por recurso e cada doc lista o seu:
  - lista → `{data, pagination}` · `/all` → `{data, total}` · `/options` → objeto puro
  - `/:id` → DTO puro · `/finished-this-year` → `{results, has_more, next_cursor, total_count, ...}`
- [ ] `docs/ERROR_HANDLING.md` (book_journal) e `src/utils/error*` dos fronts.

### Auth (login, token, middleware)

- [ ] `docs/auth.md`, `docs/api-reference.md` (seção Autenticação) e `README.md`.
- [ ] `docs/SECURITY.md` + `AGENTS.md` de cada frontend.
- [ ] `README.md` da raiz (linhas de Auth).
- [ ] Gotcha do `notion_api/AGENTS.md` se mexer em `write_middlewares`.

### Rate limit, cache e env vars

- [ ] `docs/rate-limit-notion.md`, `README.md` (Environment Variables) e
      `.env.example`.
- [ ] `AGENTS.md` do backend (bloco Stack) + linha de rate limit no `docs/API.md`
      dos fronts (é 3 req/s **por domínio de integração**, não por IP).

---

## 3. Verificação antes de dar a tarefa por pronta

1. Rodar o grep das rotas no código (`lib/domains/*/routes.js`, `server.js`) e
   conferir contra as tabelas de `docs/api-reference.md` e `README.md`.
2. Conferir os schemas Zod (`lib/domains/*/schema.js`): todo campo/documentado
   precisa existir no schema e vice-versa — mensagens de erro em pt-BR.
3. Conferir envelopes de resposta no `controller.js` de cada domínio (é lá que o
   `{ data: ... }` é montado, não no service).
4. Procurar por resíduos: `GET /api/users` e header `X-User-Id` **nunca** podem
   voltar a ser documentados como existentes.
5. `npm run format` e `npm run lint` no `notion_api` (o Prettier formata os
   `.md`); nos fronts, `npm run lint`/`npm run build` conforme o `AGENTS.md` de
   cada um.

---

## 4. Regras de escrita

- pt-BR em tudo, exceto `README.md` (inglês).
- Não inventar campo, rota, envelope ou lista fixa de opções: a fonte é o schema
  Zod do backend e o `GET */options` (opções vêm do Notion).
- Mensagens de erro são citadas **exatamente** como o backend as devolve.
- Não "corrigir" gotchas documentados no `AGENTS.md` sem conferir o código.
- Commits só quando pedido explicitamente; um commit por mudança lógica
  (`docs: ...`).
