import { z } from 'zod'

export const createEntertainmentSchema = z.object({
  name: z.string({ error: 'Nome é obrigatório' }),
  status: z.string().optional(),
  progress: z.string().optional(),
  rating: z.coerce.number().min(1).max(10).optional(),
  type: z.union([z.string(), z.array(z.string())]).optional(),
  date: z.string().optional(),
  nacionalidade: z.string().optional(),
  studios: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  episodesSeen: z.number().int().min(0).optional(),
  episodes: z.number().int().positive().optional(),
  coverUrl: z.string().optional(),
})

export const updateEntertainmentSchema = z.object({
  name: z.string().optional(),
  status: z.string().optional(),
  progress: z.string().optional(),
  rating: z.coerce.number().min(1).max(10).nullable().optional(),
  type: z.union([z.string(), z.array(z.string())]).optional(),
  date: z.string().optional(),
  nacionalidade: z.string().optional(),
  studios: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  episodesSeen: z.number().int().min(0).nullable().optional(),
  episodes: z.number().int().positive().nullable().optional(),
  coverUrl: z.string().optional(),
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
  const firstError = error.errors?.[0]
  return {
    error: 'Validation Error',
    message: firstError?.message || 'Dados inválidos',
    details: error.errors?.map(e => ({
      path: e.path.join('.'),
      message: e.message
    }))
  }
}