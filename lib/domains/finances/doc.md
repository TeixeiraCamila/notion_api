# Domínio `finances`

Finanças pessoais multi-database: despesas, receitas, transferências, contas e
categorias — 5 databases Notion sob a mesma página raiz. Montado em `/api/finances`.

Inclui o **parcelamento de compras** (`POST /expenses/installments`), o **resumo
de cartão** (`GET /cartao`) e enriquecimento de respostas (conta/categoria/compra
expandidos sem chamadas extras no front).

## Arquivos

| Arquivo                     | O que faz                                                                            | Exports                                                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routes.js`                 | Raiz do domínio: `POST /expenses/installments` e `GET /cartao` + 5 sub-routers       | `router` (default)                                                                                                                                                                                                |
| `controller.js`             | 5 controllers da factory + 3 handlers específicos                                    | `expenses_controller`, `incomes_controller`, `transfers_controller`, `accounts_controller`, `categories_controller`, `get_cartao_handler`, `create_expenses_installments_handler`, `get_expenses_by_year_handler` |
| `service.js`                | CRUD por recurso, resolução de ids por nome, enriquecimento, parcelamento e cartão   | `accounts_service`, `categories_service`, `expenses_service`, `incomes_service`, `transfers_service`, `get_cartao`                                                                                                |
| `schema.js`                 | Schemas Zod de CRUD, queries e cartão/parcelamento                                   | `create/update/list_*` (5 recursos), `create_installments_schema`, `cartao_query_schema`, helpers de id/query                                                                                                     |
| `mappers.js`                | Página Notion ↔ objeto, **um par por recurso**                                       | `map_expense_page/to_notion`, `map_income_*`, `map_transfer_*`, `map_account_page`, `map_category_page`                                                                                                           |
| `discovery.js`              | Varre a página raiz procurando os child databases (a env aponta para página, não DB) | `descobrir_databases(client, root_id)`                                                                                                                                                                            |
| `backup/notion_export.json` | Exportação de segurança (dado, não código)                                           | —                                                                                                                                                                                                                 |

## Rotas

| Método           | Caminho                                             | Auth          | Descrição                                                         |
| ---------------- | --------------------------------------------------- | ------------- | ----------------------------------------------------------------- |
| `GET`            | `/api/finances/`                                    | não           | Índice dos sub-recursos + `/cartao`                               |
| `GET`            | `/api/finances/cartao`                              | não           | Limite/usado/disponível/fatura por cartão (`?mes=AAAA-MM`)        |
| `GET`            | `/api/finances/accounts/resumo?mes=AAAA-MM&id=UUID` | não           | Saldo e totais mensais por conta (id opcional; sem id, todas)     |
| `POST`           | `/api/finances/expenses/installments`               | **sim**       | Cria N parcelas em lote (ver abaixo)                              |
| `GET`            | `/api/finances/expenses/ano/:ano`                   | não           | Despesas com `Payment Date` no ano (`:ano` = AAAA), sem paginação |
| `GET/POST`       | `/api/finances/{expenses,incomes,transfers}`        | não / **sim** | CRUD dos 3 recursos com movimento (escritas autenticadas)         |
| `GET`            | `/api/finances/accounts`                            | não           | Somente leitura (`read_only: true`) — o Notion é a fonte          |
| `GET/POST`       | `/api/finances/categories`                          | não / **sim** | CRUD de categorias (escritas autenticadas; nome + orçamento)      |
| `GET`            | `/api/finances/<recurso>/all`                       | não           | Todos os registros sem paginação                                  |
| `GET`            | `/api/finances/<recurso>/options`                   | não           | Opções de select/status                                           |
| `PATCH`/`DELETE` | `/api/finances/<recurso>/:id`                       | **sim**       | Atualização / exclusão lógica                                     |

## Como funciona

### Discovery e databases

`NOTION_FINANCES_DATABASE_ID` aponta para uma **página**; `discovery.js` varre
os blocos achatando os child databases (`Expenses`, `Incomes`, `Transfers`,
`Accounts`, `Categories`) e cacheia o mapa em `finances:databases`. Cada
`create_domain_service` recebe `get_database_id: () => database_id('Nome')`.

### Resolução conta/categoria

Toda escrita passa por `resolver_relacoes(dados, ['conta', 'categoria'])`: aceita
**id UUID ou nome exato** e converte para id (nome inexistente → 400 pt-BR).

### Enriquecimento

As relações saem só com ids; `contexto_expenses()` monta Maps id→objeto e
`enriquecer_expense` adiciona `contaData`, `categoriasData` e `compraData`
(self-relation embutida em 1 nível só, sem recursão).

### Parcelamento (`POST /expenses/installments`)

1. Valida com `create_installments_schema` (`totalAmount`, `purchaseDate`,
   `parcelas` até 72, `parcelasValores` opcional).
2. **Regra de crédito**: com `parcelas > 1`, a conta precisa ter
   `Tipo = Crédito` — checagem prévia (antes de criar qualquer linha) que
   devolve 400 se a conta não existir ou for Débito. `parcelas = 1` aceita
   qualquer conta.
3. **Mês inicial por tipo de conta**: em Crédito a 1ª parcela vence no mês
   seguinte à compra (`mes_inicial = 1`, ciclo da fatura); em Débito vence na
   própria data (`mes_inicial = 0`).
4. `criar_compra_parcelada` no service: resolve relações → monta as parcelas
   (distribuição automática em centavos inteiros com `Math.round` antes do
   floor, resto na última; ou usa os valores editados, validando soma com
   tolerância de 0,01) → cria sequencialmente (rate limit 3 req/s) → linka a
   self-relation `Compra` entre as irmãs → responde enriquecido.
5. **Não atômico**: falha no meio deixa as criadas no Notion, não linka e
   propaga o erro.
6. Datas: `somar_meses_com_ultimo_dia` mantém o dia ou clampa no último dia do
   mês (31/01 → 28/02) e soma o `mes_inicial` do tipo de conta.

### Despesas do ano (`GET /expenses/ano/:ano`)

Faz o `fetch_all` em cache (já pagina tudo) e filtra por
`paymentDate.startsWith('AAAA-')`, enriquecendo igual ao `list` — resposta
`{ data, total }` sem paginação. Registrada via `extra_get_routes`, antes de `/:id`.

### Cartão (`GET /cartao`)

Para cada conta `Tipo = Crédito`: `disponivel = limite − (despesas −
valores recebidos (transferências para o cartão + receitas na conta do cartão)`, nunca abaixo de 0; `faturaDoMes` soma despesas com
`paymentDate` no mês pedido.

### Resumo mensal das contas (`GET /accounts/resumo`)

Recebe o mês obrigatório em `?mes=AAAA-MM` e o UUID opcional em `?id=UUID`.
Sem id, retorna todas as contas. Para cada conta, retorna somente `saldo`
(saldo final do mês), `totalExpenses` e `totalIncomes`, além do id e nome para
identificação. Transferências afetam o saldo, mas não os totais de despesas e
receitas. Despesas usam `Payment Date`, com fallback para `Date`. O caminho
legado `/accounts/:id/resumo?mes=AAAA-MM` permanece aceito.

## Observações e gotchas

- **Método de pagamento não é campo**: deriva do `Tipo` da conta (fonte única).
  O filtro `metodo=credito|debito` resolve um OR sobre a relation Account.
- `POST /expenses/installments` é registrada **antes** dos `router.use('/...')`
  dos sub-routers (a primeira camada que casa o path ganha).
- accounts é somente leitura: mudanças de conta acontecem no Notion. Categories agora aceita escrita (`POST`/`PATCH`/`DELETE` autenticados; só nome e orçamento mensal).
- Schemas de stats (`cashflow_stats_query_schema`, `categories_stats_query_schema`,
  `resumo_stats_query_schema`) existem em `schema.js` mas **não têm rota nem
  service** — pendentes.
- Doc do feature de parcelamento (detalhado, linha a linha):
  `docs/parcelamento-despesas.md` (na raiz do workspace).
