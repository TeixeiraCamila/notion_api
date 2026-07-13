// Dependências: service de entretenimento e schemas Zod para validação
import * as entertainmentService from './service.js'
import {
  createEntertainmentSchema,
  updateEntertainmentSchema,
  entertainmentIdParamSchema,
  listEntertainmentQuerySchema,
  formatZodError
} from './schema.js'

// Controller: lista registros com suporte a paginação, busca textual e filtro por status
export async function listEntertainment(req, res) {
  const validation = listEntertainmentQuerySchema.safeParse(req.query)
  if (!validation.success) return res.status(400).json(formatZodError(validation.error))

  const { pageSize, startCursor, search, status, studios, tags } = validation.data

  try {
    const result = await entertainmentService.listEntertainment({ pageSize, startCursor, search, status, studios, tags })
    res.json(result)
  } catch (error) {
    res.status(500).json({ error: 'Erro ao listar entretenimento', message: error.message })
  }
}

// Controller: retorna todos os registros sem paginação (uso interno/estatísticas)
export async function fetchAllEntertainment(req, res) {
  try {
    const items = await entertainmentService.fetchAllEntertainment()
    res.json({ data: items, total: items.length })
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar entretenimento', message: error.message })
  }
}

// Controller: busca registro específico por ID do Notion, com tratamento de 404
export async function getEntertainment(req, res) {
  const validation = entertainmentIdParamSchema.safeParse(req.params)
  if (!validation.success) return res.status(400).json(formatZodError(validation.error))

  const { id } = validation.data

  try {
    const item = await entertainmentService.fetchEntertainmentById(id)
    res.json(item)
  } catch (error) {
    if (error.code === 'object_not_found' || error.status === 404) {
      return res.status(404).json({ error: 'Entretenimento não encontrado', message: error.message })
    }
    res.status(500).json({ error: 'Erro ao buscar entretenimento', message: error.message })
  }
}

// Controller: cria novo registro de entretenimento no banco Notion
export async function createEntertainment(req, res) {
  const validation = createEntertainmentSchema.safeParse(req.body)
  
  if (!validation.success) {
    console.log('Validation error:', validation.error.errors)
    return res.status(400).json(formatZodError(validation.error))
  }

  try {
    const item = await entertainmentService.createEntertainment(validation.data)
    res.status(201).json(item)
  } catch (error) {
    res.status(500).json({ error: 'Erro ao criar entretenimento', message: error.message })
  }
}

// Controller: atualiza registro existente (PATCH parcial) com validação dupla
export async function updateEntertainment(req, res) {
  const paramValidation = entertainmentIdParamSchema.safeParse(req.params)
  if (!paramValidation.success) return res.status(400).json(formatZodError(paramValidation.error))

  const bodyValidation = updateEntertainmentSchema.safeParse(req.body)
  
  if (!bodyValidation.success) {
    console.log('Validation error:', JSON.stringify(bodyValidation.error, null, 2))
    console.log('Issues:', bodyValidation.error.issues)
    return res.status(400).json(formatZodError(bodyValidation.error))
  }

  const { id } = paramValidation.data

  try {
    const item = await entertainmentService.updateEntertainment(id, bodyValidation.data)
    res.json(item)
  } catch (error) {
    if (error.code === 'object_not_found' || error.status === 404) {
      return res.status(404).json({ error: 'Entretenimento não encontrado', message: error.message })
    }
    res.status(500).json({ error: 'Erro ao atualizar entretenimento', message: error.message })
  }
}

// Controller: deleta registro (arquiva no Notion) — soft delete
export async function deleteEntertainment(req, res) {
  const validation = entertainmentIdParamSchema.safeParse(req.params)
  if (!validation.success) return res.status(400).json(formatZodError(validation.error))

  const { id } = validation.data

  try {
    const result = await entertainmentService.deleteEntertainment(id)
    res.json(result)
  } catch (error) {
    if (error.code === 'object_not_found' || error.status === 404) {
      return res.status(404).json({ error: 'Entretenimento não encontrado', message: error.message })
    }
    res.status(500).json({ error: 'Erro ao deletar entretenimento', message: error.message })
  }
}

// Controller: retorna opções de select/multi_select/status do banco Notion
export async function getOptions(req, res) {
  try {
    const options = await entertainmentService.getOptions()
    res.json(options)
  } catch (error) {
    res.status(500).json({ error: 'Erro ao obter opções', message: error.message })
  }
}