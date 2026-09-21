/**
 * Controller de livros — combina CRUD genérico (factory) com handlers domain-specific.
 *
 * 7 handlers genéricos: list, get_all, get_by_id, create, update, remove, get_options
 * 1 handler domain-specific: get_stats (estatísticas agregadas)
 */
import { create_domain_controller } from '../factory.js';
import * as book_service from './service.js';
import {
  create_book_schema,
  update_book_schema,
  book_id_param_schema,
  list_books_query_schema,
} from './schema.js';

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
