// Controller de entretenimento: CRUD genérico da factory + handlers específicos.
// Genéricos: list, get_all, get_by_id, create, update, remove, get_options;
// específicos: update_status e get_finished_this_year.
import { create_domain_controller } from '../factory.js';
import * as entertainment_service from './service.js';
import {
  create_entertainment_schema,
  update_entertainment_schema,
  update_entertainment_status_schema,
  entertainment_id_param_schema,
  list_entertainment_query_schema,
  finished_this_year_entertainment_query_schema,
  format_zod_error,
} from './schema.js';

const base = create_domain_controller(entertainment_service, {
  create_schema: create_entertainment_schema,
  update_schema: update_entertainment_schema,
  id_param_schema: entertainment_id_param_schema,
  list_query_schema: list_entertainment_query_schema,
});

// Re-export dos 7 handlers genéricos do CRUD
export const { list, get_all, get_by_id, create, update, remove, get_options } = base;

// PATCH /:id/status — define apenas o Status de um item (corpo estrito).
export async function update_status(req, res) {
  const pv = entertainment_id_param_schema.safeParse(req.params);
  if (!pv.success) return res.status(400).json(format_zod_error(pv.error));

  // Corpo estrito: chave extra é erro, não strip silencioso (z.object descarta sem avisar)
  const unexpected_keys = Object.keys(req.body || {}).filter((key) => key !== 'status');
  if (unexpected_keys.length > 0) {
    const recebidos = unexpected_keys.join(', ');
    return res.status(400).json({
      error: 'Erro de validação',
      message:
        `Esta rota aceita apenas o campo "status". Recebidos: ${recebidos}. ` +
        'Para outros campos, use PATCH /api/entertainment/:id.',
      code: 'VALIDATION_ERROR',
    });
  }

  const bv = update_entertainment_status_schema.safeParse(req.body);
  if (!bv.success) return res.status(400).json(format_zod_error(bv.error));

  res.json(await entertainment_service.update_status(pv.data.id, bv.data.status));
}

// GET /finished-this-year — itens com data de término no ano informado.
export async function get_finished_this_year(req, res) {
  const qv = finished_this_year_entertainment_query_schema.safeParse(req.query);
  if (!qv.success) return res.status(400).json(format_zod_error(qv.error));

  const { year, pageSize, startCursor, includeAll, sort } = qv.data;
  const result = await entertainment_service.get_entertainment_finished_this_year(year, {
    pageSize,
    startCursor,
    includeAll,
    sort,
  });
  res.json(result);
}
