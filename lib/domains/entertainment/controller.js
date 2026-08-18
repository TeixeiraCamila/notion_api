// Dependências: service de entretenimento e schemas Zod para validação
import * as entertainmentService from './service.js';
import {
  createEntertainmentSchema,
  updateEntertainmentSchema,
  entertainmentIdParamSchema,
  listEntertainmentQuerySchema,
  formatZodError,
} from './schema.js';

// Controller: lista registros com suporte a paginação, busca textual e filtro por status.
// Erros são delegados ao errorHandler global (Express 5 repassa a rejeição).
export async function listEntertainment(req, res) {
  const validation = listEntertainmentQuerySchema.safeParse(req.query);
  if (!validation.success) return res.status(400).json(formatZodError(validation.error));

  const { pageSize, startCursor, search, status, studios, tags } = validation.data;
  const result = await entertainmentService.listEntertainment({
    pageSize,
    startCursor,
    search,
    status,
    studios,
    tags,
  });
  res.json(result);
}

// Controller: retorna todos os registros sem paginação (uso interno/estatísticas)
export async function fetchAllEntertainment(req, res) {
  const items = await entertainmentService.fetchAllEntertainment();
  res.json({ data: items, total: items.length });
}

// Controller: busca registro específico por ID do Notion. Erros 404/500
// são formatados pelo errorHandler global via mapNotionError no service.
export async function getEntertainment(req, res) {
  const validation = entertainmentIdParamSchema.safeParse(req.params);
  if (!validation.success) return res.status(400).json(formatZodError(validation.error));

  const { id } = validation.data;
  res.json(await entertainmentService.fetchEntertainmentById(id));
}

// Controller: cria novo registro de entretenimento no banco Notion
export async function createEntertainment(req, res) {
  const validation = createEntertainmentSchema.safeParse(req.body);
  if (!validation.success) {
    console.log('Validation error:', validation.error.errors);
    return res.status(400).json(formatZodError(validation.error));
  }

  const item = await entertainmentService.createEntertainment(validation.data);
  res.status(201).json(item);
}

// Controller: atualiza registro existente (PATCH parcial) com validação dupla
export async function updateEntertainment(req, res) {
  const paramValidation = entertainmentIdParamSchema.safeParse(req.params);
  if (!paramValidation.success) return res.status(400).json(formatZodError(paramValidation.error));

  const bodyValidation = updateEntertainmentSchema.safeParse(req.body);
  if (!bodyValidation.success) {
    console.log('Validation error:', JSON.stringify(bodyValidation.error, null, 2));
    console.log('Issues:', bodyValidation.error.issues);
    return res.status(400).json(formatZodError(bodyValidation.error));
  }

  const { id } = paramValidation.data;
  res.json(await entertainmentService.updateEntertainment(id, bodyValidation.data));
}

// Controller: deleta registro (arquiva no Notion) — soft delete
export async function deleteEntertainment(req, res) {
  const validation = entertainmentIdParamSchema.safeParse(req.params);
  if (!validation.success) return res.status(400).json(formatZodError(validation.error));

  const { id } = validation.data;
  res.json(await entertainmentService.deleteEntertainment(id));
}

// Controller: retorna opções de select/multi_select/status do banco Notion
export async function getOptions(req, res) {
  res.json(await entertainmentService.getOptions());
}
