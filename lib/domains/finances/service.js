// Service do domínio finances: CRUD por recurso via factory (multi-database),
// leitura de Accounts/Categories, resolução de ids do database e o GET /cartao.
// Método de pagamento não existe como campo: vem do Tipo da conta (fonte única).
import { get_client, get_cache } from '../../client.js';
import { create_domain_service } from '../factory.js';
import { ValidationError } from '../../errors.js';
import { descobrir_databases } from './discovery.js';
import {
  map_expense_page,
  map_expense_to_notion,
  map_income_page,
  map_income_to_notion,
  map_transfer_page,
  map_transfer_to_notion,
  map_account_page,
  map_category_page,
} from './mappers.js';

const DOMAIN = 'finances';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function eh_uuid(valor) {
  return typeof valor === 'string' && UUID_RE.test(valor);
}

function get_domain() {
  const domain = get_client(DOMAIN);
  if (!domain) throw new Error(`Domínio ${DOMAIN} não configurado no .env`);
  return domain;
}

// ─── Databases (discovery + cache) ───────────────────────────────────────────

// A env aponta para a raiz (página); descobre os child databases uma vez e cacheia
const DISCOVERY_KEY = 'finances:databases';

async function database_id(titulo_db) {
  const cache = get_cache();
  let mapa = cache.get(DISCOVERY_KEY);
  if (!mapa) {
    const { client, databaseId } = get_domain();
    mapa = await descobrir_databases(client, databaseId);
    cache.set(DISCOVERY_KEY, mapa);
  }
  const id = mapa?.[titulo_db];
  if (!id) {
    throw new ValidationError(`Database "${titulo_db}" não encontrado na página de finances`);
  }
  return id;
}

// ─── Contas e Categorias: base de resolução e leitura ───────────────────────

export const accounts_service = create_domain_service({
  domain_name: DOMAIN,
  resource: 'accounts',
  label: 'Conta',
  map_page: map_account_page,
  map_properties: () => ({}),
  build_filters: () => [],
  get_database_id: () => database_id('Accounts'),
  sort: [{ property: 'Account', direction: 'ascending' }],
  title_field: 'name',
  notion_title_property: 'Account',
});

export const categories_service = create_domain_service({
  domain_name: DOMAIN,
  resource: 'categories',
  label: 'Categoria',
  map_page: map_category_page,
  map_properties: () => ({}),
  build_filters: () => [],
  get_database_id: () => database_id('Categories'),
  sort: [{ property: 'Category', direction: 'ascending' }],
  title_field: 'name',
  notion_title_property: 'Category',
});

// ─── Resolução conta/categoria por id OU nome ────────────────────────────────

async function resolver_conta(valor) {
  if (valor === undefined || valor === null || eh_uuid(valor)) return valor;
  const conta = (await accounts_service.fetch_all()).find((c) => c.name === valor);
  if (!conta) throw new ValidationError(`Conta não encontrada: ${valor}`);
  return conta.id;
}

async function resolver_categorias(valores) {
  if (valores === undefined || valores === null) return valores;
  const todas = await categories_service.fetch_all();
  return valores.map((valor) => {
    if (eh_uuid(valor)) return valor;
    const categoria = todas.find((c) => c.name === valor);
    if (!categoria) throw new ValidationError(`Categoria não encontrada: ${valor}`);
    return categoria.id;
  });
}

// converte contas/categorias dadas por nome para ids antes de montar as properties
async function resolver_relacoes(dados, campos) {
  const pronto = { ...dados };
  for (const campo of campos) {
    if (pronto[campo] === undefined) continue;
    pronto[campo] =
      campo === 'categoria'
        ? await resolver_categorias(pronto[campo])
        : await resolver_conta(pronto[campo]);
  }
  return pronto;
}

// ─── Expenses ────────────────────────────────────────────────────────────────

async function build_expense_filters({ de, ate, conta, categoria, semCategoria } = {}) {
  const filters = [];

  if (de) filters.push({ property: 'Payment Date', date: { on_or_after: de } });
  if (ate) filters.push({ property: 'Payment Date', date: { on_or_before: ate } });
  if (conta) {
    filters.push({ property: 'Account', relation: { contains: await resolver_conta(conta) } });
  }
  if (categoria?.length) {
    const ids = await resolver_categorias(categoria);
    filters.push({ or: ids.map((id) => ({ property: 'Category', relation: { contains: id } })) });
  }
  if (semCategoria) {
    filters.push({ property: 'Category', relation: { is_empty: true } });
  }

  return filters;
}

// Método é derivado do Tipo das contas — resolve para um OR sobre a relation Account
async function contas_do_metodo(metodo) {
  const tipo = metodo === 'credito' ? 'Crédito' : 'Débito';
  return (await accounts_service.fetch_all()).filter((c) => c.tipo === tipo).map((c) => c.id);
}

const expenses_base = create_domain_service({
  domain_name: DOMAIN,
  resource: 'expenses',
  label: 'Despesa',
  map_page: map_expense_page,
  map_properties: map_expense_to_notion,
  build_filters: async ({ metodo, ...rest }) => {
    const filters = await build_expense_filters(rest);
    if (metodo) {
      const contas = await contas_do_metodo(metodo);
      if (contas.length > 0) {
        filters.push({
          or: contas.map((id) => ({ property: 'Account', relation: { contains: id } })),
        });
      }
    }
    return filters;
  },
  get_database_id: () => database_id('Expenses'),
  sort: [{ property: 'Payment Date', direction: 'descending' }],
  title_field: 'name',
  notion_title_property: 'Expense',
});

// ─── Enriquecimento de respostas ─────────────────────────────────────────────
// As relações (conta/categoria/compra) saem só com ids; resolvemos os objetos
// completos em campos novos (contaData, categoriasData, compraData) para o front
// montar a tela sem chamadas extras. A self-relation compra é embutida num único
// nível (parcelas sem campos expandidos), evitando recursão infinita no JSON.

// Resolve os objetos de referência em Maps id → objeto. As despesas vêm do base
// (sem enriquecimento) para as parcelas aninhadas da compra ficarem só no nível 1.
async function contexto_expenses() {
  const [contas, categorias, despesas] = await Promise.all([
    accounts_service.fetch_all(),
    categories_service.fetch_all(),
    expenses_base.fetch_all(),
  ]);
  return {
    contas: new Map(contas.map((conta) => [conta.id, conta])),
    categorias: new Map(categorias.map((categoria) => [categoria.id, categoria])),
    despesas: new Map(despesas.map((despesa) => [despesa.id, despesa])),
  };
}

// Receitas só referenciam conta
async function contexto_incomes() {
  const contas = await accounts_service.fetch_all();
  return { contas: new Map(contas.map((conta) => [conta.id, conta])) };
}

function enriquecer_expense(despesa, contexto) {
  return {
    ...despesa,
    contaData: contexto.contas.get(despesa.conta ?? '') ?? null,
    categoriasData: (despesa.categoria ?? [])
      .map((id) => contexto.categorias.get(id))
      .filter(Boolean),
    compraData: (despesa.compra ?? []).map((id) => contexto.despesas.get(id)).filter(Boolean),
  };
}

function enriquecer_income(receita, contexto) {
  return { ...receita, contaData: contexto.contas.get(receita.conta ?? '') ?? null };
}

async function enriquecer_lista(lista, contexto, enriquecer) {
  const data = await Promise.all(lista.data.map((item) => enriquecer(item, contexto)));
  return { ...lista, data };
}

export const expenses_service = {
  list: async (options = {}) => {
    // Sem conta do tipo pedido não existe gasto correspondente: páginas vazia
    if (options.metodo && (await contas_do_metodo(options.metodo)).length === 0) {
      const pageSize = Math.min(Number(options.pageSize) || 20, 100);
      return { data: [], pagination: { pageSize, hasMore: false, nextCursor: null } };
    }
    const [lista, contexto] = await Promise.all([expenses_base.list(options), contexto_expenses()]);
    return enriquecer_lista(lista, contexto, enriquecer_expense);
  },
  get_by_id: async (id) => {
    const [despesa, contexto] = await Promise.all([
      expenses_base.get_by_id(id),
      contexto_expenses(),
    ]);
    return enriquecer_expense(despesa, contexto);
  },
  fetch_all: async () => {
    const [despesas, contexto] = await Promise.all([
      expenses_base.fetch_all(),
      contexto_expenses(),
    ]);
    return despesas.map((despesa) => enriquecer_expense(despesa, contexto));
  },
  create: async (dados) => {
    const [despesa, contexto] = await Promise.all([
      expenses_base.create(await resolver_relacoes(dados, ['conta', 'categoria'])),
      contexto_expenses(),
    ]);
    return enriquecer_expense(despesa, contexto);
  },
  update: async (id, dados) => {
    const [despesa, contexto] = await Promise.all([
      expenses_base.update(id, await resolver_relacoes(dados, ['conta', 'categoria'])),
      contexto_expenses(),
    ]);
    return enriquecer_expense(despesa, contexto);
  },
  remove: expenses_base.remove,
  get_options: expenses_base.get_options,
};

// ─── Incomes ─────────────────────────────────────────────────────────────────

async function build_income_filters({ de, ate, conta } = {}) {
  const filters = [];
  if (de) filters.push({ property: 'Date', date: { on_or_after: de } });
  if (ate) filters.push({ property: 'Date', date: { on_or_before: ate } });
  if (conta) {
    filters.push({ property: 'Accounts', relation: { contains: await resolver_conta(conta) } });
  }
  return filters;
}

const incomes_base = create_domain_service({
  domain_name: DOMAIN,
  resource: 'incomes',
  label: 'Receita',
  map_page: map_income_page,
  map_properties: map_income_to_notion,
  build_filters: build_income_filters,
  get_database_id: () => database_id('Incomes'),
  sort: [{ property: 'Date', direction: 'descending' }],
  title_field: 'name',
  notion_title_property: 'Income',
});

export const incomes_service = {
  list: async (options = {}) => {
    const [lista, contexto] = await Promise.all([incomes_base.list(options), contexto_incomes()]);
    return enriquecer_lista(lista, contexto, enriquecer_income);
  },
  get_by_id: async (id) => {
    const [receita, contexto] = await Promise.all([incomes_base.get_by_id(id), contexto_incomes()]);
    return enriquecer_income(receita, contexto);
  },
  fetch_all: async () => {
    const [receitas, contexto] = await Promise.all([incomes_base.fetch_all(), contexto_incomes()]);
    return receitas.map((receita) => enriquecer_income(receita, contexto));
  },
  create: async (dados) => {
    const [receita, contexto] = await Promise.all([
      incomes_base.create(await resolver_relacoes(dados, ['conta'])),
      contexto_incomes(),
    ]);
    return enriquecer_income(receita, contexto);
  },
  update: async (id, dados) => {
    const [receita, contexto] = await Promise.all([
      incomes_base.update(id, await resolver_relacoes(dados, ['conta'])),
      contexto_incomes(),
    ]);
    return enriquecer_income(receita, contexto);
  },
  remove: incomes_base.remove,
  get_options: incomes_base.get_options,
};

// ─── Transfers ───────────────────────────────────────────────────────────────

async function build_transfer_filters({ de, ate, contaOrigem, contaDestino } = {}) {
  const filters = [];
  if (de) filters.push({ property: 'Date', date: { on_or_after: de } });
  if (ate) filters.push({ property: 'Date', date: { on_or_before: ate } });
  if (contaOrigem) {
    filters.push({
      property: 'From Account',
      relation: { contains: await resolver_conta(contaOrigem) },
    });
  }
  if (contaDestino) {
    filters.push({
      property: 'To Account',
      relation: { contains: await resolver_conta(contaDestino) },
    });
  }
  return filters;
}

const transfers_base = create_domain_service({
  domain_name: DOMAIN,
  resource: 'transfers',
  label: 'Transferência',
  map_page: map_transfer_page,
  map_properties: map_transfer_to_notion,
  build_filters: build_transfer_filters,
  get_database_id: () => database_id('Transfers'),
  sort: [{ property: 'Date', direction: 'descending' }],
  title_field: 'name',
  notion_title_property: 'Transactions',
});

async function criar_transferencia(dados) {
  const pronto = await resolver_relacoes(dados, ['de', 'para']);
  // Título do Notion é obrigatório: monta "De → Para" quando o app não mandou
  if (!pronto.name) {
    const contas = await accounts_service.fetch_all();
    const nome = (id) => contas.find((c) => c.id === id)?.name ?? id;
    pronto.name = `${nome(pronto.de)} → ${nome(pronto.para)}`;
  }
  return transfers_base.create(pronto);
}

export const transfers_service = {
  list: transfers_base.list,
  get_by_id: transfers_base.get_by_id,
  fetch_all: transfers_base.fetch_all,
  create: criar_transferencia,
  update: async (id, dados) =>
    transfers_base.update(id, await resolver_relacoes(dados, ['de', 'para'])),
  remove: transfers_base.remove,
  get_options: transfers_base.get_options,
};

// ─── Cartão ──────────────────────────────────────────────────────────────────

function mes_atual() {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Limite, consumo e fatura do mês por cartão (conta Tipo=Crédito).
 * Disponivel = Limite − (despesas − transferências recebidas), nunca abaixo de 0:
 * cada lançamento no cartão reduz o disponível; pagar a fatura (transferência
 * bancária → cartão) devolve o limite.
 */
export async function get_cartao({ mes } = {}) {
  const [contas, despesas, transferencias] = await Promise.all([
    accounts_service.fetch_all(),
    expenses_service.fetch_all(),
    transfers_service.fetch_all(),
  ]);

  const prefixo = mes ?? mes_atual();

  return contas
    .filter((conta) => conta.tipo === 'Crédito')
    .map((cartao) => {
      let gasto = 0;
      let fatura_do_mes = 0;
      for (const despesa of despesas) {
        if (despesa.conta !== cartao.id) continue;
        gasto += despesa.amount ?? 0;
        if (despesa.paymentDate?.startsWith(prefixo)) fatura_do_mes += despesa.amount ?? 0;
      }

      const pago = transferencias
        .filter((t) => t.para === cartao.id)
        .reduce((soma, t) => soma + (t.amount ?? 0), 0);

      const usado = Math.max(0, gasto - pago);
      const limite = cartao.limite ?? 0;

      return {
        id: cartao.id,
        nome: cartao.name,
        limite,
        usado: Math.round(usado * 100) / 100,
        disponivel: Math.round(Math.max(0, limite - usado) * 100) / 100,
        faturaDoMes: Math.round(fatura_do_mes * 100) / 100,
      };
    });
}
