// Service do domínio finances: CRUD por recurso via factory (multi-database),
// leitura de Accounts, CRUD de Categories, resolução de ids do database e o GET /cartao.
// Método de pagamento não existe como campo: vem do Tipo da conta (fonte única).
import { get_client, get_cache } from '../../client.js';
import { create_domain_service } from '../factory.js';
import { AppError, ValidationError } from '../../errors.js';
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
  map_category_to_notion,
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
  map_properties: map_category_to_notion,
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
// Relações (conta/categoria/compra) saem só com ids: resolvemos os objetos em
// campos novos (contaData etc.) e embutimos a self-relation compra num único nível.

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

// ─── Parcelamento ─────────────────────────────────────────────────────────────

// Soma `meses` a uma data ISO preservando o dia; se o dia não existir no mês
// destino (31/01 → fev), usa o último dia. Evita toISOString (converteria para UTC).
function somar_meses_com_ultimo_dia(base_iso, meses) {
  const [ano, mes, dia] = base_iso.split('-').map(Number);
  const alvo = mes - 1 + meses; // mês do Date é 0-based; estouro é normalizado
  const ultimo_dia = new Date(ano, alvo + 1, 0).getDate(); // dia 0 = último dia do mês alvo
  const data = new Date(ano, alvo, Math.min(dia, ultimo_dia)); // clamp: 31 → 28/29
  const pad = (n) => String(n).padStart(2, '0');
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}`;
}

// Cria N despesas em lote (uma por parcela) e linka todas via self-relation
// Compra. Não é atômico: falha no meio deixa as já criadas no Notion, não
// linka nada e propaga o erro
async function criar_compra_parcelada(dados) {
  // aceita conta/categoria por nome OU id; converte para id
  const resolved = await resolver_relacoes(dados, ['conta', 'categoria']);
  const qtd = resolved.parcelas; // default 1 já aplicado pelo schema

  // Conta sempre resolvida: parcelas > 1 exige crédito (parcelas 1 é despesa
  // única e passa livre em qualquer conta); validação prévia, nada é criado antes
  const conta = (await accounts_service.fetch_all()).find((c) => c.id === resolved.conta);
  if (!conta) throw new ValidationError(`Conta não encontrada: ${resolved.conta}`);
  if (qtd > 1 && conta.tipo !== 'Crédito') {
    throw new ValidationError(
      `Compras parceladas só podem ser feitas em contas de crédito: "${conta.name}" é ${conta.tipo}`
    );
  }
  // No crédito a primeira parcela cai no mês seguinte (ciclo da fatura);
  // no débito o vencimento é a própria data da compra
  const mes_inicial = conta.tipo === 'Crédito' ? 1 : 0;

  let parcelas;
  if (resolved.parcelasValores?.length) {
    // tabela editada no front: valida quantidade e soma
    if (resolved.parcelasValores.length !== qtd) {
      throw new ValidationError("Quantidade de parcelasValores difere de 'parcelas'");
    }
    const soma = resolved.parcelasValores.reduce((total, p) => total + p.amount, 0);
    if (Math.abs(soma - resolved.totalAmount) > 0.01) {
      throw new ValidationError(
        'Soma dos valores das parcelas difere do valor total (tolerância 0,01)'
      );
    }
    // a validação usa a tabela inteira; skip só impede a criação da linha
    parcelas = resolved.parcelasValores.flatMap((item, idx) =>
      item.skip
        ? []
        : [
            {
              amount: item.amount,
              paymentDate: item.paymentDate,
              // ausente → autoincrementa mantendo o índice original
              parcelaAtual: item.parcelaAtual ?? idx + 1,
            },
          ]
    );
  } else {
    // distribuição automática em centavos; resto vai na última
    // Math.round ANTES de dividir: 277.65 * 100 = 27764.999999999996 em
    // float, e um floor prematuro distribuiria 55.52 em vez de 55.53
    const total_centavos = Math.round(resolved.totalAmount * 100);
    const base_centavos = Math.floor(total_centavos / qtd);
    const resto_centavos = total_centavos - base_centavos * qtd; // < qtd sempre (floor)
    parcelas = Array.from({ length: qtd }, (_, i) => ({
      amount: (i === qtd - 1 ? base_centavos + resto_centavos : base_centavos) / 100,
      paymentDate: somar_meses_com_ultimo_dia(resolved.purchaseDate, i + mes_inicial),
      parcelaAtual: i + 1,
    }));
  }

  // criação sequencial: respeita o rate limit de 3 req/s e torna falha no
  // meio observável pelos ids já coletados
  const ids = [];
  for (const parcela of parcelas) {
    const criada = await expenses_base.create({
      name: resolved.name,
      amount: parcela.amount,
      paymentDate: parcela.paymentDate,
      date: resolved.purchaseDate, // mesma data da compra em todas
      conta: resolved.conta,
      categoria: resolved.categoria,
      totalDeParcelas: qtd,
      parcelaAtual: parcela.parcelaAtual,
      compra: [], // preenchido só depois que todas existirem
    });
    ids.push(criada.id);
  }

  // liga cada parcela às irmãs após todas criadas; qtd 1 → pula
  for (let i = 0; i < ids.length; i++) {
    const outros = ids.filter((id) => id !== ids[i]);
    if (outros.length > 0) await expenses_base.update(ids[i], { compra: outros });
  }

  // mutações limpam o cache, então o fetch já enxerga as parcelas novas
  const contexto = await contexto_expenses();
  return ids
    .map((id) => contexto.despesas.get(id))
    .filter(Boolean) // defensivo: página ainda invisível ao query do Notion
    .map((despesa) => enriquecer_expense(despesa, contexto));
}

// Despesas com Payment Date no ano (AAAA), sem paginação: fatia o fetch_all
// (cacheado) em vez de paginar de novo no Notion; enriquece igual ao list
async function despesas_do_ano(ano) {
  const [despesas, contexto] = await Promise.all([expenses_base.fetch_all(), contexto_expenses()]);
  return despesas
    .filter((despesa) => despesa.paymentDate?.startsWith(`${ano}-`))
    .sort((a, b) => (b.paymentDate ?? '').localeCompare(a.paymentDate ?? '')) // fetch_all não ordena
    .map((despesa) => enriquecer_expense(despesa, contexto));
}

// Receitas com Date no ano (AAAA), sem paginação: fatia o fetch_all
// (cacheado) em vez de paginar de novo no Notion; enriquece igual ao list
async function incomes_do_ano(ano) {
  const [receitas, contexto] = await Promise.all([incomes_base.fetch_all(), contexto_incomes()]);
  return receitas
    .filter((receita) => receita.date?.startsWith(`${ano}-`))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')) // fetch_all não ordena
    .map((receita) => enriquecer_income(receita, contexto));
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
  create_installments: criar_compra_parcelada,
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
  fetch_by_year: despesas_do_ano,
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
  fetch_by_year: incomes_do_ano,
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

// ─── Stats ──────────────────────────────────────────────────────────────────

function mes_atual() {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}

function arredondar(valor) {
  return Math.round((valor ?? 0) * 100) / 100;
}

function obter_mes(data_iso) {
  if (!data_iso) return null;
  if (typeof data_iso === 'string') return data_iso.slice(0, 7);
  if (data_iso.start) return data_iso.start.slice(0, 7);
  if (data_iso.end) return data_iso.end.slice(0, 7);
  return null;
}

// Monthly cash flow (income - expenses) with optional window
export async function get_cashflow_stats({ de, ate, meses } = {}) {
  const [despesas, receitas] = await Promise.all([
    expenses_service.fetch_all(),
    incomes_service.fetch_all(),
  ]);

  const mapa = {};

  for (const despesa of despesas) {
    const mes = obter_mes(despesa.paymentDate) || obter_mes(despesa.date);
    if (!mes) continue;
    if (de && mes < de) continue;
    if (ate && mes > ate) continue;
    mapa[mes] = mapa[mes] || { mes, receitas: 0, despesas: 0, saldo: 0 };
    mapa[mes].despesas += despesa.amount ?? 0;
  }

  for (const receita of receitas) {
    const mes = obter_mes(receita.date);
    if (!mes) continue;
    if (de && mes < de) continue;
    if (ate && mes > ate) continue;
    mapa[mes] = mapa[mes] || { mes, receitas: 0, despesas: 0, saldo: 0 };
    mapa[mes].receitas += receita.amount ?? 0;
  }

  let resultado = Object.values(mapa)
    .map((item) => ({
      mes: item.mes,
      receitas: arredondar(item.receitas),
      despesas: arredondar(item.despesas),
      saldo: arredondar(item.receitas - item.despesas),
    }))
    .sort((a, b) => a.mes.localeCompare(b.mes));

  if (meses && meses > 0) {
    resultado = resultado.slice(-meses);
  }

  return resultado;
}

// Expenses by category with optional window
export async function get_categories_stats({ de, ate } = {}) {
  const [despesas, categorias] = await Promise.all([
    expenses_service.fetch_all(),
    categories_service.fetch_all(),
  ]);

  const categorias_mapa = new Map(categorias.map((c) => [c.id, c.name]));

  const mapa = {};

  for (const despesa of despesas) {
    const mes = obter_mes(despesa.paymentDate) || obter_mes(despesa.date);
    if (de && mes && mes < de) continue;
    if (ate && mes && mes > ate) continue;

    if (!despesa.categoria || despesa.categoria.length === 0) {
      mapa['sem_categoria'] = mapa['sem_categoria'] || {
        categoriaId: null,
        categoria: 'Sem categoria',
        total: 0,
        quantidade: 0,
      };
      mapa['sem_categoria'].total += despesa.amount ?? 0;
      mapa['sem_categoria'].quantidade += 1;
      continue;
    }

    for (const cat_id of despesa.categoria) {
      const nome = categorias_mapa.get(cat_id) || 'Desconhecida';
      mapa[cat_id] = mapa[cat_id] || {
        categoriaId: cat_id,
        categoria: nome,
        total: 0,
        quantidade: 0,
      };
      mapa[cat_id].total += despesa.amount ?? 0;
      mapa[cat_id].quantidade += 1;
    }
  }

  const total_geral = Object.values(mapa).reduce((s, c) => s + c.total, 0);

  return Object.values(mapa)
    .map((item) => ({
      ...item,
      total: arredondar(item.total),
      percentual: total_geral > 0 ? arredondar((item.total / total_geral) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

// Monthly summary (default: current month)
export async function get_resumo_stats({ mes } = {}) {
  const mes_alvo = mes ?? mes_atual();
  const [despesas, receitas, contas] = await Promise.all([
    expenses_service.fetch_all(),
    incomes_service.fetch_all(),
    accounts_service.fetch_all(),
  ]);

  let receitas_mes = 0;
  let despesas_mes = 0;

  for (const receita of receitas) {
    if (obter_mes(receita.date) === mes_alvo) {
      receitas_mes += receita.amount ?? 0;
    }
  }

  for (const despesa of despesas) {
    const m = obter_mes(despesa.paymentDate) || obter_mes(despesa.date);
    if (m === mes_alvo) {
      despesas_mes += despesa.amount ?? 0;
    }
  }

  const saldos = contas.map((conta) => ({
    contaId: conta.id,
    nome: conta.name,
    tipo: conta.tipo,
    saldo: arredondar(conta.saldo ?? null),
  }));

  return {
    mes: mes_alvo,
    receitas: arredondar(receitas_mes),
    despesas: arredondar(despesas_mes),
    saldo: arredondar(receitas_mes - despesas_mes),
    saldosContas: saldos,
  };
}

// Resumo mensal por conta: saldo final e totais de receitas/despesas do período.
export async function get_account_month_summary({ id, mes }) {
  const [contas, despesas, receitas, transferencias] = await Promise.all([
    accounts_service.fetch_all(),
    expenses_service.fetch_all(),
    incomes_service.fetch_all(),
    transfers_service.fetch_all(),
  ]);
  const contas_filtradas = id ? contas.filter((conta) => conta.id === id) : contas;
  if (id && contas_filtradas.length === 0) {
    throw new AppError('Conta não encontrada', 404, 'NOT_FOUND');
  }

  return contas_filtradas.map((conta) => {
    let saldo = conta.saldoInicial ?? 0;
    let total_expenses = 0;
    let total_incomes = 0;

    for (const receita of receitas) {
      if (receita.conta !== conta.id) continue;
      const mes_movimento = obter_mes(receita.date);
      if (mes_movimento && mes_movimento <= mes) saldo += receita.amount ?? 0;
      if (mes_movimento === mes) total_incomes += receita.amount ?? 0;
    }

    for (const despesa of despesas) {
      if (despesa.conta !== conta.id) continue;
      const data = despesa.paymentDate ?? despesa.date;
      const mes_movimento = obter_mes(data);
      if (mes_movimento && mes_movimento <= mes) saldo -= despesa.amount ?? 0;
      if (mes_movimento === mes) total_expenses += despesa.amount ?? 0;
    }

    for (const transferencia of transferencias) {
      const mes_transferencia = obter_mes(transferencia.date);
      if (!mes_transferencia || mes_transferencia > mes) continue;
      if (transferencia.para === conta.id) saldo += transferencia.amount ?? 0;
      if (transferencia.de === conta.id) saldo -= transferencia.amount ?? 0;
    }

    return {
      id: conta.id,
      nome: conta.name,
      saldo: arredondar(saldo),
      totalExpenses: arredondar(total_expenses),
      totalIncomes: arredondar(total_incomes),
    };
  });
}

// ─── Cartão ──────────────────────────────────────────────────────────────────

// Limite, consumo e fatura do mês por cartão (conta Tipo=Crédito).
// Disponivel = Limite − (despesas − valores recebidos), nunca abaixo de 0.
export async function get_cartao({ mes } = {}) {
  const [contas, despesas, transferencias, receitas] = await Promise.all([
    accounts_service.fetch_all(),
    expenses_service.fetch_all(),
    transfers_service.fetch_all(),
    incomes_service.fetch_all(),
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

      const pago_por_transferencia = transferencias
        .filter((t) => t.para === cartao.id)
        .reduce((soma, t) => soma + (t.amount ?? 0), 0);

      const pago_por_receita = receitas
        .filter((r) => r.conta === cartao.id)
        .reduce((soma, r) => soma + (r.amount ?? 0), 0);

      const pago = pago_por_transferencia + pago_por_receita;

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
