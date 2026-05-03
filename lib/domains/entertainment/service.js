import { getClient, getCache, clearCache } from '../../client.js'
import { mapPageToEntertainment, mapEntertainmentToNotionProperties } from './mappers.js'

function buildCacheKey(prefix, options) {
  return Object.entries(options).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}_${v}`).join('_')
}

export async function listEntertainment(options = {}) {
  const domain = getClient('entertainment')
  if (!domain) throw new Error('Domínio entertainment não configurado no .env')

  const { client: notion } = domain
  const cacheKey = `listEntertainment_${buildCacheKey('list', options)}`
  const cachedResponse = getCache().get(cacheKey)

  if (cachedResponse) {
    console.log('⚡ Servindo listEntertainment via CACHE')
    return cachedResponse
  }

  const { pageSize = 100, startCursor = undefined, search = '', status = 'all' } = options

  try {
    const filters = []

    if (status && status !== 'all') {
      filters.push({ property: 'Status', status: { equals: status } })
    }

    if (search && search.trim()) {
      filters.push({ or: [{ property: 'Name', title: { contains: search.trim() } }] })
    }

    const queryOptions = { database_id: domain.databaseId, page_size: Math.min(Number(pageSize), 100) }
    if (startCursor) queryOptions.start_cursor = startCursor
    if (filters.length > 0) {
      queryOptions.filter = filters.length === 1 ? filters[0] : { and: filters }
    }

    const response = await notion.databases.query(queryOptions)
    const items = response.results.map(mapPageToEntertainment)

    const result = {
      data: items,
      pagination: { pageSize: queryOptions.page_size, hasMore: response.has_more, nextCursor: response.next_cursor || null }
    }

    getCache().set(cacheKey, result)
    return result
  } catch (error) {
    console.error('❌ Erro em listEntertainment():', error.message)
    throw new Error(error.message)
  }
}

export async function fetchEntertainmentById(pageId) {
  const domain = getClient('entertainment')
  if (!domain) throw new Error('Domínio entertainment não configurado no .env')

  const { client: notion } = domain
  console.log('🔍 Buscando entretenimento por ID:', pageId)

  try {
    const page = await notion.pages.retrieve({ page_id: pageId })
    return mapPageToEntertainment(page)
  } catch (error) {
    console.error('❌ Erro ao buscar entretenimento por ID:', error.message)
    throw error
  }
}

export async function fetchAllEntertainment() {
  const domain = getClient('entertainment')
  if (!domain) throw new Error('Domínio entertainment não configurado no .env')

  const { client: notion } = domain
  const cacheKey = 'fetchAllEntertainment'
  const cachedResponse = getCache().get(cacheKey)

  if (cachedResponse) {
    console.log('⚡ Servindo fetchAllEntertainment via CACHE')
    return cachedResponse
  }

  try {
    const allItems = []
    let hasMore = true
    let startCursor = undefined

    while (hasMore) {
      const queryOptions = { database_id: domain.databaseId, page_size: 100 }
      if (startCursor) queryOptions.start_cursor = startCursor

      const response = await notion.databases.query(queryOptions)
      response.results.forEach((page) => {
        const item = mapPageToEntertainment(page)
        if (item.name !== 'Sem título') allItems.push(item)
      })
      hasMore = response.has_more
      startCursor = response.next_cursor
    }

    getCache().set(cacheKey, allItems)
    return allItems
  } catch (error) {
    console.error('❌ Erro ao buscar todos os inúmerimentos:', error.message)
    throw new Error(error.message)
  }
}

export async function createEntertainment(data) {
  const domain = getClient('entertainment')
  if (!domain) throw new Error('Domínio entertainment não configurado no .env')

  const { client: notion } = domain
  console.log('📝 Criando entretenimento:', data.name)

  try {
    const properties = mapEntertainmentToNotionProperties(data)
    if (Object.keys(properties).length === 0) {
      properties.Name = { title: [{ text: { content: data.name } }] }
    }

    let cover = null
    if (data.coverUrl && data.coverUrl.trim()) {
      cover = { type: 'external', external: { url: data.coverUrl.trim() } }
    }

    const createOptions = { parent: { database_id: domain.databaseId }, properties }
    if (cover) createOptions.cover = cover

    const result = await notion.pages.create(createOptions)
    console.log('✅ Criado com ID:', result.id)
    clearCache()
    return mapPageToEntertainment(result)
  } catch (error) {
    console.error('❌ Erro ao criar entretenimento:', error.message)
    throw new Error(error.message)
  }
}

export async function updateEntertainment(pageId, data) {
  const domain = getClient('entertainment')
  if (!domain) throw new Error('Domínio entertainment não configurado no .env')

  const { client: notion } = domain
  console.log('✏️ Atualizando entretenimento ID:', pageId)

  try {
    const properties = mapEntertainmentToNotionProperties(data)

    let cover = undefined
    if (data.coverUrl !== undefined) {
      cover = data.coverUrl && data.coverUrl.trim() ? { type: 'external', external: { url: data.coverUrl.trim() } } : null
    }

    const updateOptions = { page_id: pageId, properties }
    if (cover !== undefined) updateOptions.cover = cover

    const result = await notion.pages.update(updateOptions)
    console.log('✅ Atualizado com sucesso')
    clearCache()
    return mapPageToEntertainment(result)
  } catch (error) {
    console.error('❌ Erro ao atualizar entretenimento:', error.message)
    throw new Error(error.message)
  }
}

export async function deleteEntertainment(pageId) {
  const domain = getClient('entertainment')
  if (!domain) throw new Error('Domínio entertainment não configurado no .env')

  const { client: notion } = domain
  console.log('🗑️ Deletando entretenimento ID:', pageId)

  try {
    await notion.pages.update({ page_id: pageId, archived: true })
    console.log('✅ Deletado (arquivado)')
    clearCache()
    return { success: true, id: pageId }
  } catch (error) {
    console.error('❌ Erro ao deletar entretenimento:', error.message)
    throw new Error(error.message)
  }
}

export async function getOptions() {
  const domain = getClient('entertainment')
  if (!domain) throw new Error('Domínio entertainment não configurado no .env')

  const { client: notion } = domain
  const cacheKey = 'entertainment:getOptions'
  const cachedResponse = getCache().get(cacheKey)

  if (cachedResponse) {
    console.log('⚡ Cache hit - getOptions')
    return cachedResponse
  }

  try {
    const database = await notion.databases.retrieve({ database_id: domain.databaseId })
    const properties = database.properties || {}
    const options = {}

    for (const [key, prop] of Object.entries(properties)) {
      if (prop.type === 'select' && prop.select?.options) options[key] = prop.select.options.map(o => o.name)
      else if (prop.type === 'multi_select' && prop.multi_select?.options) options[key] = prop.multi_select.options.map(o => o.name)
      else if (prop.type === 'status' && prop.status?.options) options[key] = prop.status.options.map(o => o.name)
    }

    getCache().set(cacheKey, options)
    return options
  } catch (error) {
    console.error('❌ Erro ao buscar options:', error.message)
    throw new Error(error.message)
  }
}