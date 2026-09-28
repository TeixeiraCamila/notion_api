import { z } from 'zod';
import { format_zod_error } from '../shared/validation.js';

// Schema de criação: valida todos os campos do livro com tipos e constraints
export const create_book_schema = z.object({
  name: z.string({ error: 'Nome do livro é obrigatório' }),
  author: z.array(z.string()).min(1, { error: 'Autor é obrigatório' }),
  status: z.string().optional().nullable(),
  totalPages: z.number().int().positive().optional(),
  currentPage: z.number().int().min(0).optional(),
  wasReadIn: z.array(z.string()).optional(),
  startEnd: z.string().optional(),
  coverUrl: z.string().optional(),
  type: z.union([z.string(), z.array(z.string())]).optional(),
  literaryAtlas: z.string().optional(),
  rate: z.string().optional().nullable(),
  iHaveCopy: z.boolean().optional(),
  firstPublished: z.string().optional(),
  genres: z.array(z.string()).optional(),
  publishedBy: z.array(z.string()).optional(),
  bookSeries: z.string().optional(),
  quest: z.array(z.string()).optional(),
});

// Schema auxiliar: representa range de datas com start/end opcionais
const date_range_schema = z
  .object({
    start: z.string().optional(),
    end: z.string().optional(),
  })
  .nullable()
  .optional();

// Schema de atualização: todos os campos opcionais para PATCH parcial
export const update_book_schema = z.object({
  name: z.string().optional(),
  author: z.array(z.string()).optional(),
  status: z.string().optional().nullable(),
  totalPages: z.number().int().positive().nullable().optional(),
  currentPage: z.number().int().min(0).nullable().optional(),
  wasReadIn: z.array(z.string()).optional(),
  startEnd: z.union([z.string(), date_range_schema]).optional(),
  coverUrl: z.string().optional(),
  type: z.union([z.string(), z.array(z.string())]).optional(),
  literaryAtlas: z.string().optional(),
  rate: z.string().optional().nullable(),
  iHaveCopy: z.boolean().optional(),
  firstPublished: z.string().optional(),
  genres: z.array(z.string()).optional(),
  publishedBy: z.array(z.string()).optional(),
  bookSeries: z.string().optional(),
  quest: z.array(z.string()).optional(),
});

// Schema de conteúdo: aceita blocks (array) OU content (objeto) — pelo menos um é obrigatório
export const create_content_schema = z
  .object({
    blocks: z.array(z.record(z.any())).optional(),
    content: z.record(z.any()).optional(),
  })
  .refine((data) => data.blocks || data.content, {
    message: 'Blocks ou content é obrigatório',
  });

// Schema de parâmetro de rota: ID obrigatório como string
export const book_id_param_schema = z.object({
  id: z.string({ error: 'ID do livro é obrigatório' }),
});

// Schema de query string: pageSize opcional com coerção numérica para GET
export const list_books_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
  wasReadIn: z.string().optional(),
});

export { format_zod_error };
