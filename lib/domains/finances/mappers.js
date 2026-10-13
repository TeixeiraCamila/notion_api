// Mappers do domínio finances: página Notion → objeto do app e vice-versa,
// um par por recurso (Expenses, Incomes, Transfers, Accounts, Categories).

// Título da página = texto da primeira propriedade type title
function titulo(prop) {
  return prop?.title?.map((t) => t.plain_text).join('') || null;
}

// Remove campos vazios (null, undefined, array vazio) exceto o id — mesmo padrão de books.
// Despesa sem título continua no fetch_all/se contas: money nunca sai do balanço por query.
function limpar(obj) {
  Object.keys(obj).forEach((key) => {
    const value = obj[key];
    const vazio =
      value === null || value === undefined || (Array.isArray(value) && value.length === 0);
    if (vazio && key !== 'id') delete obj[key];
  });
  return obj;
}

// ─── Expenses ────────────────────────────────────────────────────────────────

export function map_expense_page(page) {
  const p = page.properties;
  return limpar({
    id: page.id,
    name: titulo(p.Expense),
    amount: p.Amount?.number ?? null,
    paymentDate: p['Payment Date']?.date?.start ?? null,
    date: p.Date?.date?.start ?? null,
    conta: p.Account?.relation?.map((r) => r.id)[0] ?? null,
    categoria: p.Category?.relation?.map((r) => r.id) ?? [],
    compra: p.Compra?.relation?.map((r) => r.id) ?? [],
    parcelaAtual: p['N Parcela']?.number ?? null,
    totalDeParcelas: p['Total de Parcelas']?.number ?? null,
  });
}

export function map_expense_to_notion(data) {
  const properties = {};

  if (data.name !== undefined) {
    properties.Expense = { title: [{ text: { content: data.name } }] };
  }
  if (data.amount !== undefined) {
    properties.Amount = { number: data.amount };
  }
  if (data.paymentDate !== undefined) {
    properties['Payment Date'] =
      data.paymentDate === null ? { date: null } : { date: { start: data.paymentDate } };
  }
  if (data.date !== undefined) {
    properties.Date = data.date === null ? { date: null } : { date: { start: data.date } };
  }
  if (data.conta !== undefined) {
    // relation vazia limpa; conta é obrigatória no create, então aqui só troca
    properties.Account = { relation: data.conta ? [{ id: data.conta }] : [] };
  }
  if (data.categoria !== undefined) {
    properties.Category = { relation: data.categoria.map((id) => ({ id })) };
  }
  if (data.compra !== undefined) {
    properties.Compra = { relation: data.compra.map((id) => ({ id })) };
  }
  if (data.parcelaAtual !== undefined) {
    properties['N Parcela'] = { number: data.parcelaAtual };
  }
  if (data.totalDeParcelas !== undefined) {
    properties['Total de Parcelas'] = { number: data.totalDeParcelas };
  }

  return properties;
}

// ─── Incomes ─────────────────────────────────────────────────────────────────

export function map_income_page(page) {
  const p = page.properties;
  return limpar({
    id: page.id,
    name: titulo(p.Income),
    amount: p.Amount?.number ?? null,
    date: p.Date?.date?.start ?? null,
    conta: p.Accounts?.relation?.map((r) => r.id)[0] ?? null,
  });
}

export function map_income_to_notion(data) {
  const properties = {};

  if (data.name !== undefined) {
    properties.Income = { title: [{ text: { content: data.name } }] };
  }
  if (data.amount !== undefined) {
    properties.Amount = { number: data.amount };
  }
  if (data.date !== undefined) {
    properties.Date = data.date === null ? { date: null } : { date: { start: data.date } };
  }
  if (data.conta !== undefined) {
    properties.Accounts = { relation: data.conta ? [{ id: data.conta }] : [] };
  }

  return properties;
}

// ─── Transfers ───────────────────────────────────────────────────────────────

export function map_transfer_page(page) {
  const p = page.properties;
  return limpar({
    id: page.id,
    name: titulo(p.Transactions),
    amount: p.Amount?.number ?? null,
    date: p.Date?.date?.start ?? null,
    de: p['From Account']?.relation?.map((r) => r.id)[0] ?? null,
    para: p['To Account']?.relation?.map((r) => r.id)[0] ?? null,
  });
}

export function map_transfer_to_notion(data) {
  const properties = {};

  if (data.name !== undefined) {
    properties.Transactions = { title: [{ text: { content: data.name } }] };
  }
  if (data.amount !== undefined) {
    properties.Amount = { number: data.amount };
  }
  if (data.date !== undefined) {
    properties.Date = data.date === null ? { date: null } : { date: { start: data.date } };
  }
  if (data.de !== undefined) {
    properties['From Account'] = { relation: data.de ? [{ id: data.de }] : [] };
  }
  if (data.para !== undefined) {
    properties['To Account'] = { relation: data.para ? [{ id: data.para }] : [] };
  }

  return properties;
}

// ─── Accounts (somente leitura) ──────────────────────────────────────────────

export function map_account_page(page) {
  const p = page.properties;
  return limpar({
    id: page.id,
    name: titulo(p.Account),
    tipo: p.Tipo?.select?.name ?? null,
    saldoInicial: p['Initial Amount']?.number ?? null,
    limite: p.Limite?.number ?? null,
    diaFechamento: p['Dia Fechamento']?.number ?? null,
    diaVencimento: p['Dia Vencimento']?.number ?? null,
    // Saldo da fórmula do Notion (Initial + receitas − despesas ± transferências)
    saldo: p.Balance?.formula?.number ?? null,
  });
}

// ─── Categories ──────────────────────────────────────────────────────────────

export function map_category_page(page) {
  const p = page.properties;
  return limpar({
    id: page.id,
    name: titulo(p.Category),
    orcamentoMensal: p['Monthly Budget']?.number ?? null,
  });
}

// Escrita: só nome (título) e orçamento mensal; o resto vive no Notion
export function map_category_to_notion(data) {
  const properties = {};
  if (data.name !== undefined) {
    properties.Category = { title: [{ text: { content: data.name } }] };
  }
  if (data.orcamentoMensal !== undefined) {
    properties['Monthly Budget'] = { number: data.orcamentoMensal };
  }
  return properties;
}
