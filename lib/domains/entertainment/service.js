// Dependências: cliente Notion, cache global e mapeadores de entretenimento
import { getClient, getCache, clearCache, limitedClientCall } from '../../client.js';
import { mapNotionError } from '../../errors.js';
import { mapPageToEntertainment, mapEntertainmentToNotionProperties } from './mappers.js';

// Função auxiliar: gera chave de cache a partir de parâmetros de consulta
function buildCacheKey(options) {
  return Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}_${v}`)
    .join('_');
}

// Service: consulta banco Notion com filtros, paginação e cache integrado
export async function listEntertainment(options = {}) {
  const domain = getClient('entertainment');
  if (!domain) throw new Error('Domínio entertainment não configurado no .env');

  const { client: notion } = domain;
  const cacheKey = `entertainment:list_${buildCacheKey(options)}`;
  const cachedResponse = getCache().get(cacheKey);

  if (cachedResponse) {
    console.log('⚡ Servindo listEntertainment via CACHE');
    return cachedResponse;
  }

  const {
    pageSize = 100,
    startCursor = undefined,
    search = '',
    status = 'all',
    studios = undefined,
    tags = undefined,
  } = options;

  try {
    const filters = [];

    if (status && status !== 'all') {
      filters.push({ property: 'Status', status: { equals: status } });
    }

    if (search && search.trim()) {
      filters.push({ or: [{ property: 'Name', title: { contains: search.trim() } }] });
    }

    if (studios && studios.trim()) {
      const studiosArray = studios
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s);
      if (studiosArray.length > 0) {
        filters.push({
          property: 'Studios/Streaming',
          multi_select: { contains: studiosArray[0] },
        });
        for (let i = 1; i < studiosArray.length; i++) {
          filters.push({
            property: 'Studios/Streaming',
            multi_select: { contains: studiosArray[i] },
          });
        }
      }
    }

    if (tags && tags.trim()) {
      const tagsArray = tags
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t);
      if (tagsArray.length > 0) {
        filters.push({ property: 'Genres/Tags', multi_select: { contains: tagsArray[0] } });
        for (let i = 1; i < tagsArray.length; i++) {
          filters.push({ property: 'Genres/Tags', multi_select: { contains: tagsArray[i] } });
        }
      }
    }

    const queryOptions = {
      database_id: domain.databaseId,
      page_size: Math.min(Number(pageSize), 100),
    };
    if (startCursor) queryOptions.start_cursor = startCursor;
    if (filters.length > 0) {
      queryOptions.filter = filters.length === 1 ? filters[0] : { and: filters };
    }

    // Rate limit aplicado à consulta no banco Notion
    const response = await limitedClientCall('entertainment', () =>
      notion.databases.query(queryOptions)
    );
    const items = response.results.map(mapPageToEntertainment);

    const result = {
      data: items,
      pagination: {
        pageSize: queryOptions.page_size,
        hasMore: response.has_more,
        nextCursor: response.next_cursor || null,
      },
    };

    getCache().set(cacheKey, result);
    return result;
  } catch (error) {
    console.error('❌ Erro em listEntertainment():', error.message);
    throw mapNotionError(error, 'Entretenimento');
  }
}

// Service: busca registro individual pelo ID do Notion
export async function fetchEntertainmentById(pageId) {
  const domain = getClient('entertainment');
  if (!domain) throw new Error('Domínio entertainment não configurado no .env');

  const { client: notion } = domain;
  console.log('🔍 Buscando entretenimento por ID:', pageId);

  try {
    // Rate limit aplicado à busca individual por ID
    const page = await limitedClientCall('entertainment', () =>
      notion.pages.retrieve({ page_id: pageId })
    );
    return mapPageToEntertainment(page);
  } catch (error) {
    console.error('❌ Erro ao buscar entretenimento por ID:', error.message);
    throw mapNotionError(error, 'Entretenimento');
  }
}

// Service: busca todos os registros paginando até o fim (resultado completo)
export async function fetchAllEntertainment() {
  const domain = getClient('entertainment');
  if (!domain) throw new Error('Domínio entertainment não configurado no .env');

  const { client: notion } = domain;
  const cacheKey = 'entertainment:all';
  const cachedResponse = getCache().get(cacheKey);

  if (cachedResponse) {
    console.log('⚡ Servindo fetchAllEntertainment via CACHE');
    return cachedResponse;
  }

  try {
    const allItems = [];
    let hasMore = true;
    let startCursor = undefined;

    while (hasMore) {
      const queryOptions = { database_id: domain.databaseId, page_size: 100 };
      if (startCursor) queryOptions.start_cursor = startCursor;

      // Rate limit aplicado à consulta no banco Notion
      const response = await limitedClientCall('entertainment', () =>
        notion.databases.query(queryOptions)
      );
      response.results.forEach((page) => {
        const item = mapPageToEntertainment(page);
        if (item.name !== 'Sem título') allItems.push(item);
      });
      hasMore = response.has_more;
      startCursor = response.next_cursor;
    }

    getCache().set(cacheKey, allItems);
    return allItems;
  } catch (error) {
    console.error('❌ Erro ao buscar todos os entretenimentos:', error.message);
    throw mapNotionError(error, 'Entretenimento');
  }
}

// Service: cria nova página de entretenimento no Notion com invalidação de cache
export async function createEntertainment(data) {
  const domain = getClient('entertainment');
  if (!domain) throw new Error('Domínio entertainment não configurado no .env');

  const { client: notion } = domain;
  console.log('📝 Criando entretenimento:', data.name);

  try {
    const properties = mapEntertainmentToNotionProperties(data);
    if (Object.keys(properties).length === 0) {
      properties.Name = { title: [{ text: { content: data.name } }] };
    }

    const createOptions = { parent: { database_id: domain.databaseId }, properties };

    // Rate limit aplicado à criação da página
    const result = await limitedClientCall('entertainment', () =>
      notion.pages.create(createOptions)
    );
    console.log('✅ Criado com ID:', result.id);
    clearCache('entertainment');
    return mapPageToEntertainment(result);
  } catch (error) {
    console.error('❌ Erro ao criar entretenimento:', error.message);
    throw mapNotionError(error, 'Entretenimento');
  }
}

// Service: atualiza propriedades de uma página de entretenimento existente
export async function updateEntertainment(pageId, data) {
  const domain = getClient('entertainment');
  if (!domain) throw new Error('Domínio entertainment não configurado no .env');

  const { client: notion } = domain;
  console.log('✏️ Atualizando entretenimento ID:', pageId);

  try {
    const properties = mapEntertainmentToNotionProperties(data);

    const updateOptions = { page_id: pageId, properties };

    // Rate limit aplicado à atualização da página
    const result = await limitedClientCall('entertainment', () =>
      notion.pages.update(updateOptions)
    );
    console.log('✅ Atualizado com sucesso');
    clearCache('entertainment');
    return mapPageToEntertainment(result);
  } catch (error) {
    console.error('❌ Erro ao atualizar entretenimento:', error.message);
    throw mapNotionError(error, 'Entretenimento');
  }
}

// Service: arquiva página (deleção lógica) no Notion — soft delete
export async function deleteEntertainment(pageId) {
  const domain = getClient('entertainment');
  if (!domain) throw new Error('Domínio entertainment não configurado no .env');

  const { client: notion } = domain;
  console.log('🗑️ Deletando entretenimento ID:', pageId);

  try {
    // Rate limit aplicado ao arquivamento (soft delete)
    await limitedClientCall('entertainment', () =>
      notion.pages.update({ page_id: pageId, archived: true })
    );
    console.log('✅ Deletado (arquivado)');
    clearCache('entertainment');
    return { success: true, id: pageId };
  } catch (error) {
    console.error('❌ Erro ao deletar entretenimento:', error.message);
    throw mapNotionError(error, 'Entretenimento');
  }
}

// Service: extrai opções de select/multi_select/status do schema do banco Notion
export async function getOptions() {
  const domain = getClient('entertainment');
  if (!domain) throw new Error('Domínio entertainment não configurado no .env');

  const { client: notion } = domain;
  const cacheKey = 'entertainment:getOptions';
  const cachedResponse = getCache().get(cacheKey);

  if (cachedResponse) {
    console.log('⚡ Cache hit - getOptions');
    return cachedResponse;
  }

  try {
    // Rate limit aplicado à consulta de metadados do database
    const database = await limitedClientCall('entertainment', () =>
      notion.databases.retrieve({ database_id: domain.databaseId })
    );
    const properties = database.properties || {};
    const options = {};

    for (const [key, prop] of Object.entries(properties)) {
      if (prop.type === 'select' && prop.select?.options)
        options[key] = prop.select.options.map((o) => o.name);
      else if (prop.type === 'multi_select' && prop.multi_select?.options)
        options[key] = prop.multi_select.options.map((o) => o.name);
      else if (prop.type === 'status' && prop.status?.options)
        options[key] = prop.status.options.map((o) => o.name);
    }

    getCache().set(cacheKey, options);
    return options;
  } catch (error) {
    console.error('❌ Erro ao buscar options:', error.message);
    throw mapNotionError(error, 'Entretenimento');
  }
}
