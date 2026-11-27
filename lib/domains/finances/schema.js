// Schemas Zod do domínio finances — Expenses/Incomes/Transfers (CRUD) e queries de stats/card.
import { z } from 'zod';
import { format_zod_error } from '../shared/validation.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Data no formato que o Notion aceita como date start (AAAA-MM-DD)
const iso_date = (error) => z.iso.date({ error });

// Método não existe como campo no Notion: vem do Tipo da conta (fonte única).
// Segue só como filtro de listagem — o service resolve as contas correspondentes
const metodo_schema = z.enum(['debito', 'credito'], {
  error: 'Método inválido: use debito ou credito',
});

// Express 5 usa o parser "simple": ?categoria=A&categoria=B vira array,
// ?categoria=A,B vira string. Normaliza e deduplica nos dois casos.
const categoria_query_schema = z
  .union([z.string(), z.array(z.string())])
  .transform((value) => (Array.isArray(value) ? value : value.split(',')))
  .transform((list) => [...new Set(list.map((c) => c.trim()).filter(Boolean))]);

// Query string booleana: z.coerce.boolean() trataria 'false' como true
const bool_query_schema = z.enum(['true', 'false']).transform((value) => value === 'true');

// z.uuid barra id ausente e id malformado; a função distingue os dois casos
// (com error string fixo, um id inválido responderia "é obrigatório")
const id_param_schema = (label) =>
  z.object({
    id: z.uuid({
      error: (issue) =>
        issue.input === undefined ? `ID da ${label} é obrigatório` : `ID da ${label} inválido`,
    }),
  });

// ─── Expenses ────────────────────────────────────────────────────────────────

// Criação: name/amount/conta/paymentDate obrigatórios — conta é a fonte única de débito/crédito
export const create_expense_schema = z.object({
  name: z
    .string({ error: 'Nome é obrigatório' })
    .trim()
    .min(1, { error: 'Nome não pode ser vazio' }),
  amount: z.number({ error: 'Valor é obrigatório' }),
  paymentDate: iso_date('Data de pagamento é obrigatória (use AAAA-MM-DD)'),
  date: iso_date().optional().nullable(),
  // id OU nome da linha em Accounts (conta ou cartão); obrigatória para toda despesa
  conta: z.string({ error: 'Conta é obrigatória' }),
  // ids OU nomes de Categories; aceita vários porque há linhas com 2 categorias
  categoria: z.array(z.string()).optional(),
  // ids das parcelas irmãs na self-relation Compra (o Notion reciprociza os dois lados)
  compra: z.array(z.string()).optional(),
  parcelaAtual: z.number().int().min(0).optional().nullable(),
  totalDeParcelas: z.number().int().min(0).optional().nullable(),
});

// Atualização parcial: nullable limpa a property no Notion
// (conta não aceita null: a relação é obrigatória e só pode trocar, não sumir)
export const update_expense_schema = z.object({
  name: z.string().trim().min(1, { error: 'Nome não pode ser vazio' }).optional(),
  amount: z.number().optional(),
  paymentDate: iso_date().nullable().optional(),
  date: iso_date().nullable().optional(),
  conta: z.string().optional(),
  categoria: z.array(z.string()).optional(),
  // nullable limpa a relação no Notion
  compra: z.array(z.string()).nullable().optional(),
  parcelaAtual: z.number().int().min(0).nullable().optional(),
  totalDeParcelas: z.number().int().min(0).nullable().optional(),
});

export const expense_id_param_schema = id_param_schema('despesa');

// GET /expenses/ano/:ano — ano no formato AAAA (janela de Payment Date)
export const expense_year_param_schema = z.object({
  ano: z.string().regex(/^\d{4}$/, { error: 'Ano inválido (use AAAA)' }),
});

// GET /incomes/ano/:ano — ano no formato AAAA (janela de Payment Date)
export const income_year_param_schema = z.object({
  ano: z.string().regex(/^\d{4}$/, { error: 'Ano inválido (use AAAA)' }),
});

export const list_expenses_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  // filtro derivado: service resolve via Tipo das contas (não há property Método)
  metodo: metodo_schema.optional(),
  conta: z.string().optional(),
  categoria: categoria_query_schema.optional(),
  de: iso_date().optional(),
  ate: iso_date().optional(),
  semCategoria: bool_query_schema.optional(),
});

// ─── Incomes ─────────────────────────────────────────────────────────────────

export const create_income_schema = z.object({
  name: z
    .string({ error: 'Nome é obrigatório' })
    .trim()
    .min(1, { error: 'Nome não pode ser vazio' }),
  amount: z.number({ error: 'Valor é obrigatório' }),
  date: iso_date('Data é obrigatória (use AAAA-MM-DD)'),
  conta: z.string({ error: 'Conta é obrigatória' }),
});

// conta não aceita null: a relação é obrigatória e só pode trocar, não sumir
export const update_income_schema = z.object({
  name: z.string().trim().min(1, { error: 'Nome não pode ser vazio' }).optional(),
  amount: z.number().optional(),
  date: iso_date().nullable().optional(),
  conta: z.string().optional(),
});

export const income_id_param_schema = id_param_schema('receita');

export const list_incomes_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  conta: z.string().optional(),
  de: iso_date().optional(),
  ate: iso_date().optional(),
});

// ─── Transfers ───────────────────────────────────────────────────────────────

export const create_transfer_schema = z.object({
  // Opcional: o mapper pode montar "De → Para" quando vier vazio
  name: z.string().trim().min(1).optional(),
  amount: z.number({ error: 'Valor é obrigatório' }),
  date: iso_date().optional().nullable(),
  de: z.string({ error: 'Conta de origem é obrigatória' }),
  para: z.string({ error: 'Conta de destino é obrigatória' }),
});

// de/para não aceitam null: transferência sem origem/destino não fecha o balanço
export const update_transfer_schema = z.object({
  name: z.string().trim().min(1).nullable().optional(),
  amount: z.number().optional(),
  date: iso_date().nullable().optional(),
  de: z.string().optional(),
  para: z.string().optional(),
});

export const transfer_id_param_schema = id_param_schema('transferência');

export const list_transfers_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  contaOrigem: z.string().optional(),
  contaDestino: z.string().optional(),
  de: iso_date().optional(),
  ate: iso_date().optional(),
});

// ─── Accounts e Categories (somente leitura) ─────────────────────────────────

export const account_id_param_schema = id_param_schema('conta');

export const list_accounts_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
});

export const account_month_summary_schema = z.object({
  id: z.uuid({ error: 'ID da conta inválido' }).optional(),
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, {
    error: 'Mês inválido (use AAAA-MM)',
  }),
});

export const category_id_param_schema = id_param_schema('categoria');

export const list_categories_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
});

// Escrita de categorias: só nome (título) e orçamento mensal
export const create_category_schema = z.object({
  name: z
    .string({ error: 'Nome é obrigatório' })
    .trim()
    .min(1, { error: 'Nome não pode ser vazio' })
    .max(100, { error: 'Nome deve ter no máximo 100 caracteres' }),
  orcamentoMensal: z
    .number({ error: 'Orçamento mensal deve ser um número' })
    .nonnegative({ error: 'Orçamento mensal não pode ser negativo' })
    .finite({ error: 'Orçamento mensal inválido' })
    .optional()
    .nullable(),
});
export const update_category_schema = create_category_schema.partial();

// ─── Stats ───────────────────────────────────────────────────────────────────

// Janela opcional por Payment Date; padrão (últimos meses) é decisão do service
export const cashflow_stats_query_schema = z.object({
  de: iso_date().optional(),
  ate: iso_date().optional(),
  meses: z.coerce.number().int().min(1).max(36).optional(),
});

export const categories_stats_query_schema = z.object({
  de: iso_date().optional(),
  ate: iso_date().optional(),
});

// Mês no formato AAAA-MM; ausente = mês atual
export const resumo_stats_query_schema = z.object({
  mes: z
    .string()
    .regex(/^\d{4}-\d{2}$/, { error: 'Mês inválido (use AAAA-MM)' })
    .optional(),
});

// ─── Cartão ──────────────────────────────────────────────────────────────────

// GET /cartao — limite/usado/disponível por cartão de Crédito;
// mes define qual fatura do mês mostrar (padrão: mês atual)
export const cartao_query_schema = z.object({
  mes: z
    .string()
    .regex(/^\d{4}-\d{2}$/, { error: 'Mês inválido (use AAAA-MM)' })
    .optional(),
});

// Compra parcelada em lote (batch): cria N despesas em um único request
export const create_installments_schema = z.object({
  name: z
    .string({ error: 'Nome é obrigatório' })
    .trim()
    .min(1, { error: 'Nome não pode ser vazio' }),
  // valor total da compra, não da parcela
  totalAmount: z.number({ error: 'Valor total é obrigatório' }).positive(),
  // data da compra (para todas as parcelas), não da parcela
  purchaseDate: iso_date('Data da compra é obrigatória (use AAAA-MM-DD)'),
  // quantidade de parcelas, não da parcela
  parcelas: z.number().int().min(1).max(72).optional().default(1),
  // id da conta
  conta: z.string({ error: 'Conta é obrigatória' }),
  categoria: z.array(z.string()).optional(),
  // valores/datas/parcelaAtual editáveis para cada parcela
  parcelasValores: z
    .array(
      z.object({
        amount: z.number().positive({ error: 'Valor da parcela deve ser positivo' }),
        paymentDate: iso_date('Data de vencimento da parcela é obrigatória (use AAAA-MM-DD)'),
        parcelaAtual: z.number().int().min(1).optional().nullable(),
        // linha removida no front: entra na validação, mas não é cadastrada
        skip: z.boolean().optional().default(false),
      })
    )
    .optional(),
});

export { format_zod_error };
