import { z } from 'zod'

const coerceToNumberOrNull = (val) => {
  if (val === '' || val === null || val === undefined) return null
  const num = Number(val)
  return isNaN(num) ? null : num
}

const coerceToIntOrNull = (val) => {
  if (val === '' || val === null || val === undefined) return null
  const num = Number(val)
  return isNaN(num) ? null : Math.floor(num)
}

export const createEntertainmentSchema = z.object({
  name: z.string({ error: 'Nome é obrigatório' }),
  status: z.string().optional().nullable(),
  progress: z.string().optional().nullable(),
  rating: z.string().optional().nullable(),
  type: z.string().optional().nullable(),
  date: z.object({
    start: z.string().optional(),
    end: z.string().optional(),
  }).optional().nullable(),
  nacionalidade: z.string().optional().nullable(),
  studios: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  episodesSeen: z.preprocess(coerceToIntOrNull, z.number().int().min(0).nullable().optional()),
  episodes: z.preprocess(coerceToIntOrNull, z.number().int().min(0).nullable().optional()),
  coverUrl: z.string().optional().nullable(),
  quest: z.array(z.string()).optional(),
})

export const updateEntertainmentSchema = z.object({
  name: z.string().optional(),
  status: z.string().optional().nullable(),
  progress: z.string().optional().nullable(),
  rating: z.string().optional().nullable(),
  type: z.string().optional().nullable(),
  date: z.object({
    start: z.string().optional(),
    end: z.string().optional(),
  }).optional().nullable(),
  nacionalidade: z.string().optional().nullable(),
  studios: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  episodesSeen: z.preprocess(coerceToIntOrNull, z.number().int().min(0).nullable().optional()),
  episodes: z.preprocess(coerceToIntOrNull, z.number().int().min(0).nullable().optional()),
  coverUrl: z.string().optional().nullable(),
  quest: z.array(z.string()).optional(),
})

export const entertainmentIdParamSchema = z.object({
  id: z.string({ error: 'ID do entretenimento é obrigatório' }),
})

export const listEntertainmentQuerySchema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
})

export function formatZodError(error) {
  return {
    error: 'Validation Error',
    message: 'Dados inválidos',
    details: error.errors?.map(e => ({
      path: e.path.join('.'),
      message: e.message
    }))
  }
}