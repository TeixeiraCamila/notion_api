/**
 * Controller de livros — combina CRUD genérico (factory) com handlers específicos do domínio.
 *
 * 7 handlers genéricos: list, get_all, get_by_id, create, update, remove, get_options
 * 1 handler específico do domínio: get_stats (estatísticas agregadas)
 */
import { create_domain_controller } from '../factory.js';
import * as book_service from './service.js';
import {
  create_book_schema,
  update_book_schema,
  book_id_param_schema,
  list_books_query_schema,
  finished_this_year_books_query_schema,
} from './schema.js';
import { format_zod_error } from '../shared/validation.js';

// CRUD genérico via factory — valida com schemas de books e delega ao service
const base = create_domain_controller(book_service, {
  create_schema: create_book_schema,
  update_schema: update_book_schema,
  id_param_schema: book_id_param_schema,
  list_query_schema: list_books_query_schema,
});

// Re-export dos 7 handlers genéricos do CRUD
export const { list, get_all, get_by_id, create, update, remove, get_options } = base;

/**
 * GET /stats — estatísticas agregadas de todos os livros.
 * Inclui: total, status, páginas, ratings, autores, gêneros, leituras por ano.
 */
export async function get_stats(_req, res) {
  res.json(await book_service.get_book_stats());
}

/**
 * GET /finished-this-year — livros com data de término no ano informado.
 * Requer query param: year (número). Paginação: pageSize, startCursor.
 */
export async function get_finished_this_year(req, res) {
  const qv = finished_this_year_books_query_schema.safeParse(req.query);
  if (!qv.success) return res.status(400).json(format_zod_error(qv.error));

  const { year, pageSize, startCursor } = qv.data;
  const result = await book_service.get_books_finished_this_year(year, {
    pageSize,
    startCursor,
  });
  res.json(result);
}
