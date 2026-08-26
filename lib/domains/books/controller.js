/**
 * Controller de livros — combina CRUD genérico (factory) com handlers domain-specific.
 *
 * 7 handlers genéricos: list, getAll, getById, create, update, remove, getOptions
 * 1 handler domain-specific: getStats (estatísticas agregadas)
 */
import { createDomainController } from '../factory.js';
import * as bookService from './service.js';
import {
  createBookSchema,
  updateBookSchema,
  bookIdParamSchema,
  listBooksQuerySchema,
} from './schema.js';

// CRUD genérico via factory — valida com schemas de books e delega ao service
const base = createDomainController(bookService, {
  createSchema: createBookSchema,
  updateSchema: updateBookSchema,
  idParamSchema: bookIdParamSchema,
  listQuerySchema: listBooksQuerySchema,
});

// Re-export dos 7 handlers genéricos do CRUD
export const { list, getAll, getById, create, update, remove, getOptions } = base;

/**
 * GET /stats — estatísticas agregadas de todos os livros.
 * Inclui: total, status, páginas, ratings, autores, gêneros, leituras por ano.
 */
export async function getStats(_req, res) {
  res.json(await bookService.getBookStats());
}
