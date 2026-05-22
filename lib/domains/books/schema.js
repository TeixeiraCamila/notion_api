import { z } from "zod";

const STATUS_OPTIONS = ["To be read", "Reading", "Read", "DNF"];
const RATE_OPTIONS = ["❤", "⭐⭐⭐⭐⭐", "⭐⭐⭐⭐", "⭐⭐⭐", "⭐⭐", "⭐"];

export const createBookSchema = z.object({
  name: z.string({ error: "Nome do livro é obrigatório" }),
  author: z.array(z.string()).min(1, { error: "Autor é obrigatório" }),
  status: z.string().optional().nullable(),
  totalPages: z.number().int().positive().optional(),
  currentlyOn: z.number().int().min(0).optional(),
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

const dateRangeSchema = z
  .object({
    start: z.string().optional(),
    end: z.string().optional(),
  })
  .nullable()
  .optional();

export const updateBookSchema = z.object({
  name: z.string().optional(),
  author: z.array(z.string()).optional(),
  status: z.string().optional().nullable(),
  totalPages: z.number().int().positive().nullable().optional(),
  currentlyOn: z.number().int().min(0).nullable().optional(),
  wasReadIn: z.array(z.string()).optional(),
  startEnd: z.union([z.string(), dateRangeSchema]).optional(),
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

export const createContentSchema = z
  .object({
    blocks: z.array(z.record(z.any())).optional(),
    content: z.record(z.any()).optional(),
  })
  .refine((data) => data.blocks || data.content, {
    message: "Blocks ou content é obrigatório",
  });

export const bookIdParamSchema = z.object({
  id: z.string({ error: "ID do livro é obrigatório" }),
});

export const listBooksQuerySchema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
});

export const contentQuerySchema = z.object({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  startCursor: z.string().optional(),
});

export function formatZodError(error) {
  const firstError = error.errors?.[0];
  return {
    error: "Validation Error",
    message: firstError?.message || "Dados inválidos",
    details: error.errors?.map((e) => ({
      path: e.path.join("."),
      message: e.message,
    })),
  };
}
