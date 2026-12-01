// Schemas Zod do domínio books: validação de create/update, params, queries e filtros.
import { z } from 'zod';
import { format_zod_error } from '../shared/validation.js';

// Schema auxiliar: representa range de datas com start/end opcionais
const date_range_schema = z
  .object({
    start: z.string().optional(),
    end: z.string().optional(),
  })
  .nullable()
  .optional();

// Schema de criação: valida todos os campos do livro com tipos e constraints
export const create_book_schema = z.object({
  title: z.string({ error: 'Título do livro é obrigatório' }),
  author: z.array(z.string()).min(1, { error: 'Autor é obrigatório' }),
  status: z.string().optional().nullable(),
  pages: z
    .object({
      totalPages: z.number().int().positive().optional(),
      currentlyPage: z.number().int().positive().optional(),
    })
    .optional(),
  wasReadIn: z.array(z.string()).optional(),
  startEnd: z.union([z.string(), date_range_schema]).optional(),
  coverUrl: z.string().optional(),
  type: z.union([z.string(), z.array(z.string())]).optional(),
  literaryAtlas: z.string().optional(),
  rate: z.string().optional().nullable(),
  iHaveCopy: z.boolean().optional(),
  firstPublished: z.string().optional(),
  genres: z.array(z.string()).optional(),
  publishedBy: z.string().optional(),
  seriesInfo: z
    .object({
      // Nullable: string vazia ou null viram { select: null } no mapper, que é a
      // única forma de o Notion limpar um select
      bookSeries: z.string().nullable().optional(),
      volume: z.number().int().positive().nullable().optional(),
    })
    .optional(),
});

// Schema de atualização: todos os campos opcionais para PATCH parcial
export const update_book_schema = z.object({
  title: z.string().optional(),
  author: z.array(z.string()).optional(),
  status: z.string().optional().nullable(),
  pages: z
    .object({
      totalPages: z.number().int().positive().nullable().optional(),
      currentlyPage: z.number().int().positive().nullable().optional(),
    })
    .optional(),
  wasReadIn: z.array(z.string()).optional(),
  startEnd: z.union([z.string(), date_range_schema]).optional(),
  coverUrl: z.string().optional(),
  type: z.union([z.string(), z.array(z.string())]).optional(),
  literaryAtlas: z.string().optional(),
  rate: z.string().optional().nullable(),
  iHaveCopy: z.boolean().optional(),
  firstPublished: z.string().optional(),
  genres: z.array(z.string()).optional(),
  publishedBy: z.string().optional(),
  seriesInfo: z
    .object({
      // Nullable: string vazia ou null viram { select: null } no mapper, que é a
      // única forma de o Notion limpar um select
      bookSeries: z.string().nullable().optional(),
      volume: z.number().int().positive().nullable().optional(),
    })
    .optional(),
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

// Gêneros chegam em duas formas porque o Express 5 usa o parser "simple":
// ?genres=A&genres=B vira array, ?genres=A,B vira string. Normaliza nos dois casos.
const genres_query_schema = z
  .union([z.string(), z.array(z.string())])
  .transform((value) => (Array.isArray(value) ? value : value.split(',')))
  .transform((list) => [...new Set(list.map((g) => g.trim()).filter(Boolean))]);

// Campo da busca textual: title casa por substring, author/genre por multi_select
export const book_search_by_schema = z.enum(['title', 'author', 'genre'], {
  error: 'Modo de busca inválido',
});

// Schema de query string: pageSize opcional com coerção numérica para GET
export const list_books_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  search: z.string().optional(),
  searchBy: book_search_by_schema.optional(),
  status: z.string().optional(),
  wasReadIn: z.string().optional(),
  genres: genres_query_schema.optional(),
});

// Schema de query string para livros com data de término no ano informado
export const finished_this_year_books_query_schema = z.object({
  year: z.coerce.number().int().min(1900).max(2100, { error: 'Ano inválido' }),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  withStats: z.preprocess((v) => v === 'true' || v === true, z.boolean().optional()),
  includeAll: z.preprocess((v) => v === 'true' || v === true, z.boolean().optional()),
  sort: z.enum(['end_desc', 'end_asc', 'title_asc', 'title_desc', 'pages_desc']).optional(),
});

export { format_zod_error };
