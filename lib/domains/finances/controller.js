// Controller de finances — 5 CRUDs (factory) + GET /cartao, POST /expenses/installments
// e GET /expenses/ano/:ano (despesas do ano, sem paginação).
import { create_domain_controller } from '../factory.js';
import { format_zod_error } from '../shared/validation.js';
import {
  expenses_service,
  incomes_service,
  transfers_service,
  accounts_service,
  categories_service,
  get_cartao,
} from './service.js';
import {
  create_expense_schema,
  update_expense_schema,
  expense_id_param_schema,
  expense_year_param_schema,
  list_expenses_query_schema,
  create_installments_schema,
  create_income_schema,
  update_income_schema,
  income_id_param_schema,
  list_incomes_query_schema,
  create_transfer_schema,
  update_transfer_schema,
  transfer_id_param_schema,
  list_transfers_query_schema,
  account_id_param_schema,
  list_accounts_query_schema,
  category_id_param_schema,
  list_categories_query_schema,
  create_category_schema,
  update_category_schema,
  cartao_query_schema,
} from './schema.js';

export const expenses_controller = create_domain_controller(expenses_service, {
  create_schema: create_expense_schema,
  update_schema: update_expense_schema,
  id_param_schema: expense_id_param_schema,
  list_query_schema: list_expenses_query_schema,
});

export const incomes_controller = create_domain_controller(incomes_service, {
  create_schema: create_income_schema,
  update_schema: update_income_schema,
  id_param_schema: income_id_param_schema,
  list_query_schema: list_incomes_query_schema,
});

export const transfers_controller = create_domain_controller(transfers_service, {
  create_schema: create_transfer_schema,
  update_schema: update_transfer_schema,
  id_param_schema: transfer_id_param_schema,
  list_query_schema: list_transfers_query_schema,
});

export const accounts_controller = create_domain_controller(accounts_service, {
  create_schema: null,
  update_schema: null,
  id_param_schema: account_id_param_schema,
  list_query_schema: list_accounts_query_schema,
});

export const categories_controller = create_domain_controller(categories_service, {
  create_schema: create_category_schema,
  update_schema: update_category_schema,
  id_param_schema: category_id_param_schema,
  list_query_schema: list_categories_query_schema,
});

// GET /cartao — limite/usado/disponível/fatura do mês por cartão.
export async function get_cartao_handler(req, res) {
  const v = cartao_query_schema.safeParse(req.query);
  if (!v.success) return res.status(400).json(format_zod_error(v.error));
  res.json({ data: await get_cartao(v.data) });
}

// POST /expenses/installments — cria N parcelas de uma compra em lote, validando
// com o schema de lote (totalAmount/purchaseDate/parcelas, não o de despesa única).
export async function create_expenses_installments_handler(req, res) {
  const v = create_installments_schema.safeParse(req.body);
  if (!v.success) return res.status(400).json(format_zod_error(v.error));
  const parcelas = await expenses_service.create_installments(v.data);
  res.status(201).json({ data: parcelas });
}

// GET /expenses/ano/:ano — todas as despesas com Payment Date no ano, sem paginação
export async function get_expenses_by_year_handler(req, res) {
  const v = expense_year_param_schema.safeParse(req.params);
  if (!v.success) return res.status(400).json(format_zod_error(v.error));
  const data = await expenses_service.fetch_by_year(v.data.ano);
  res.json({ data, total: data.length });
}
