// Schemas Zod do domínio entertainment: validação de create/update, status, params e queries.
import { z } from 'zod';
import { format_zod_error } from '../shared/validation.js';

// Pré-processador: converte para inteiro ou null (usado em episódios vistos/total)
const coerce_to_int_or_null = (val) => {
  if (val === '' || val === null || val === undefined) return null;
  const num = Number(val);
  return isNaN(num) ? null : Math.floor(num);
};

// Schema de criação: valida nome obrigatório + campos opcionais de entretenimento
export const create_entertainment_schema = z.object({
  name: z
    .string({ error: 'Nome é obrigatório' })
    .trim()
    .min(1, { error: 'Nome não pode ser vazio' }),
  status: z.string().trim().optional().nullable(),
  obs: z.string().trim().max(2000, { error: 'Obs deve ter no máximo 2000 caracteres' }).optional().nullable(),
  plot: z.string().trim().max(5000, { error: 'Plot deve ter no máximo 5000 caracteres' }).optional().nullable(),
  rating: z.string().trim().optional().nullable(),
  type: z.string().trim().optional().nullable(),
  date: z
    .object({
      start: z.string().trim().optional(),
      end: z.string().trim().optional(),
    })
    .optional()
    .nullable(),
  nacionalidade: z.string().trim().optional().nullable(),
  studios: z.array(z.string().trim().min(1)).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  episodesSeen: z.preprocess(coerce_to_int_or_null, z.number().int().min(0).nullable().optional()),
  episodes: z.preprocess(coerce_to_int_or_null, z.number().int().min(0).nullable().optional()),
  coverUrl: z.string().trim().url({ error: 'coverUrl deve ser uma URL válida' }).optional().nullable(),
});

// Schema de atualização: todos os campos opcionais para PATCH parcial
export const update_entertainment_schema = z.object({
  name: z.string().trim().min(1, { error: 'Nome não pode ser vazio' }).optional(),
  status: z.string().trim().optional().nullable(),
  obs: z.string().trim().max(2000, { error: 'Obs deve ter no máximo 2000 caracteres' }).optional().nullable(),
  plot: z.string().trim().max(5000, { error: 'Plot deve ter no máximo 5000 caracteres' }).optional().nullable(),
  rating: z.string().trim().optional().nullable(),
  type: z.string().trim().optional().nullable(),
  date: z
    .object({
      start: z.string().trim().optional(),
      end: z.string().trim().optional(),
    })
    .optional()
    .nullable(),
  nacionalidade: z.string().trim().optional().nullable(),
  studios: z.array(z.string().trim().min(1)).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  episodesSeen: z.preprocess(coerce_to_int_or_null, z.number().int().min(0).nullable().optional()),
  episodes: z.preprocess(coerce_to_int_or_null, z.number().int().min(0).nullable().optional()),
  coverUrl: z.string().trim().url({ error: 'coverUrl deve ser uma URL válida' }).optional().nullable(),
});

// Schema da rota PATCH /:id/status — corpo único; chaves extras são barradas no controller.
// Sem nullable de propósito: null zeraria o Status no Notion e o 200 voltaria sem o campo,
// porque mappers.js apaga propriedades vazias. Para limpar o status, use PATCH /:id.
export const update_entertainment_status_schema = z.object({
  status: z
    .string({ error: 'Status é obrigatório' })
    .trim()
    .min(1, { error: 'Status não pode ser vazio' }),
});

// Schema de parâmetro de rota: ID obrigatório como string
export const entertainment_id_param_schema = z.object({
  id: z.string({ error: 'ID do entretenimento é obrigatório' }),
});

// Schema de query string: busca, paginação e filtros opcionais para GET
export const list_entertainment_query_schema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
  studios: z.string().optional(),
  tags: z.string().optional(),
});

// Schema de query string para entretenimento com data de término no ano informado
export const finished_this_year_entertainment_query_schema = z.object({
  year: z.coerce.number().int().min(1900).max(2100, { error: 'Ano inválido' }),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  includeAll: z.preprocess((v) => v === 'true' || v === true, z.boolean().optional()),
  sort: z.enum(['end_desc', 'end_asc', 'name_asc', 'name_desc']).optional(),
});

export { format_zod_error };
