# Análise e Otimizações do Projeto

REST API unificada para **books** e **entertainment** usando Notion (Node.js + Express 5, ESM, Vercel).

Status: ✅ concluído · ⚠️ concluído com pendência · ⏳ pendente

## 🔴 Segurança (crítico)

1. ✅ **`express.static(__dirname)` expõe todo o projeto** (`server.js:59`)
   Qualquer pessoa pode baixar `/server.js`, `/lib/*`, `/package.json`, `node_modules`.
   Servir apenas um diretório `public/` (só favicon) ou remover o static.

   > Commit: `fix(security): restringe static a public/` ✅

2. ✅ **CORS bloqueado retorna 500** (`server.js:43`)
   O `Error` passado ao callback do CORS não tem `statusCode`, caindo no handler global como 500. Deveria ser 403.

   > Commit: `fix: devolve 403 em origem CORS bloqueada` ✅

3. ✅ **Sem rate limit/retry para Notion**
   A API do Notion limita ~3 req/s por integração. Um pico de requests (especialmente cold start) gera 429.
   Falta retry com backoff + limitação de requisições.
   > Commit: `feat: adiciona rate limit e retry com backoff` ✅

## 🟠 Bugs / corretude

4. ✅ **`invalidateCacheIfParamsChanged`** (`books/service.js:13-26`)
   Usa estado global mutável `lastSearchParams` — race condition em requests concorrentes e é redundante
   (a chave de cache já inclui search/status). Remover.

   > Commit: `fix(books): remove invalidação global por parâmetros` ✅

5. ⚠️ **`clearCache()` limpa cache de TODOS os domínios**
   `flushAll()` global. Uma mutação em books invalida entertainment e vice-versa.
   Invalidar por prefixo (`flushByPrefix`).

   > Commit: `refactor: invalida cache por domínio` ✅ (parcial)
   > **Pendência:** a invalidação por prefixo (`startsWith`) não cobre `listBooks_*` / `fetchAllBooks`
   > (e `listEntertainment_*` / `fetchAllEntertainment`), só `books:getOptions`. Após create/update/delete,
   > listas e `/all` servem cache obsoleto por até 5min (TTL). Falta renomear as chaves para prefixo de domínio
   > (`books:list_*`, `books:all`) ou ampliar o `clearCache`.

6. ✅ **Services re-empacotam erros com `new Error(error.message)`**
   Perdem `code`/`status` do Notion — quebra a detecção de 404 nos controllers
   (`controller.js:65`, `112`, etc.) que checam `error.code === "object_not_found"`.

   > Commit: `fix: preserva code/status dos erros do Notion` ✅

7. ⏳ **`updatePageContent`** (`books/service.js:287-289`)
   Deleta blocos em loop `await` sequencial — N requisições seriais. Paralelizar com `Promise.all` (com limite de concorrência).
   > Commit: `perf(books): paraleliza exclusão de blocos` (pendente)

## 🟡 Arquitetura / duplicação

8. ⏳ **Duplicação massiva entre `books` e `entertainment`**
   Services, controllers, schemas, mappers e routes são quase idênticos (~90% igual).
   Extrair uma factory genérica por domínio (config por dados).

   > Commit: `refactor: extrai factory genérica de domínios` (pendente)

9. ✅ **Código morto**
   - `lib/errors.js` inteiro (classes `AppError`, `NotionError`... e `errorHandler`) nunca importado — e o
     `server.js:130-142` duplica o `errorHandler` inline.
   - `registerDomains` e `getActiveDomains` (`domains/index.js`) nunca usados — `server.js` registra rotas manualmente.
   - `contentQuerySchema` importado em `books/controller.js:9` e nunca usado.
   - `index.js` órfãos de `books/` e `entertainment/` (ninguém importava).

   > Commit: `chore: remove código morto` ✅ (+ `chore: remove index.js órfãos dos domínios`)

10. ✅ **Controllers com try/catch redundantes**
    Express 5 já captura promises rejeitadas e repassa ao error handler. Simplificar para delegar ao middleware global de erro.

    > Commit: `refactor: delega erros ao errorHandler global` ✅ (incluído no commit do item 6)

11. ⏳ **Arquitetura serverless vs cache em memória**
    No Vercel, `node-cache` não persiste entre cold starts; cada lambda tem cache vazio.
    Considere cache externo (Upstash/Redis) ou documente que o cache é apenas "quente" em execução local.
    > Commit: `docs: documenta cache em ambiente serverless` (pendente)

## 🔵 Performance

12. ⏳ **Cache stampede**
    Em cache frio, N requests concorrentes batem no Notion. Falta single-flight (coalescing de requests in-flight).

    > Commit: `perf: adiciona single-flight ao cache` (pendente)

13. ⏳ **`/all` e `/stats`**
    Paginam o banco inteiro sem limite de tamanho — pode estourar o limite de resposta do serverless (4.5MB) com DB grande.
    Considerar paginar a resposta ou projetar campos.

    > Commit: `feat: limita payload de /all e /stats` (pendente)

14. ⏳ **`safeClone`** (`books/mappers.js:2`) e `JSON.parse(JSON.stringify())` (`users.js:35`)
    No hot path são caros e desnecessários (o Notion SDK já retorna JSON plano).
    > Commit: `perf: remove clones desnecessários no hot path` (pendente)

## 🟣 Manutenibilidade / DX

15. ⏳ **Sem testes** — nenhum script de teste no `package.json` e nenhum arquivo de teste.
    Adicionar testes (vitest + supertest) para services/controllers.

    > Commit: `test: adiciona testes de services e controllers` (pendente)

16. ⏳ **Sem lint/format** — sem ESLint/Prettier configurados.

    > Commit: `chore: configura ESLint e Prettier` (pendente)

17. ⏳ **`formatZodError` duplicado** em `books/schema.js` e `entertainment/schema.js` — mover para módulo compartilhado.

    > Commit: `refactor: centraliza formatZodError` (pendente)

18. ⏳ **Logs verbosos com emoji em produção** (`server.js:54`) — logar apenas em dev ou usar logger estruturado.

    > Commit: `refactor: condiciona logs por ambiente` (pendente)

19. ⏳ **Sem validação de env no boot** — domínios ativam silenciosamente sem credenciais; log claro no startup ajudaria debug.
    > Commit: `feat: valida env vars no boot` (pendente)
