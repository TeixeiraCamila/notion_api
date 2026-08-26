/**
 * Factory genérica de domínios — elimina duplicação entre books e entertainment.
 *
 * Gera 3 camadas a partir de configuração declarativa:
 *   1. createDomainService  → CRUD completo no Notion (list, getById, fetchAll, create, update, remove, getOptions)
 *   2. createDomainController → 7 handlers Express com validação Zod
 *   3. createDomainRoutes → 7 rotas REST padrão
 *
 * Cada domínio fornece:
 *   - config: domainName, label, mappers, buildFilters, defaultPageSize, sort
 *   - schemas: create, update, idParam, listQuery (Zod)
 *   - extensões: handlers/rotas extras (ex: getBookStats)
 */
import express from 'express';
import { getClient, getCache, clearCache, limitedClientCall } from '../client.js';
import { mapNotionError } from '../errors.js';
import { formatZodError } from './shared/validation.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Gera chave de cache a partir dos parâmetros de consulta.
 * Ex: { status: 'Read', search: 'dune' } → "status_Read_search_dune"
 *
 * @param {Object} options - Parâmetros de query
 * @returns {string} Chave de cache única
 */
function buildCacheKey(options) {
  return Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}_${v}`)
    .join('_');
}

// ─── Service Factory ─────────────────────────────────────────────────────────

/**
 * Cria service CRUD genérico para um domínio Notion.
 *
 * @param {Object} config
 * @param {string}   config.domainName     - Chave do domínio (ex: 'books')
 * @param {string}   config.label          - Nome legível para mensagens (ex: 'Livro')
 * @param {Function} config.mapPage        - Mapper Notion page → objeto do app
 * @param {Function} config.mapProperties  - Mapper objeto do app → propriedades Notion
 * @param {Function} config.buildFilters   - Recebe params de query, retorna array de filtros Notion
 * @param {number}   [config.defaultPageSize=20] - PageSize padrão para list()
 * @param {Array}    [config.sort]         - Ordenação Notion (ex: [{ property: 'Name', direction: 'ascending' }])
 * @returns {{ list, getById, fetchAll, create, update, remove, getOptions, getDomain }}
 */
export function createDomainService(config) {
  const {
    domainName,
    label,
    mapPage,
    mapProperties,
    buildFilters,
    defaultPageSize = 20,
    sort,
  } = config;

  /** Obtém cliente Notion e databaseId; lança erro se domínio não configurado */
  function getDomain() {
    const domain = getClient(domainName);
    if (!domain) throw new Error(`Domínio ${domainName} não configurado no .env`);
    return domain;
  }

  /**
   * Lista registros com filtros, paginação e cache.
   * Filtros são construídos por buildFilters() — cada domínio define seus próprios filtros.
   */
  async function list(options = {}) {
    const { client: notion, databaseId } = getDomain();
    const cacheKey = `${domainName}:list_${buildCacheKey(options)}`;
    const cached = getCache().get(cacheKey);
    if (cached) return cached;

    const {
      pageSize = defaultPageSize,
      startCursor = undefined,
      search = '',
      status = 'all',
      ...rest
    } = options;

    try {
      const filters = buildFilters({ status, search, ...rest });

      const queryOptions = {
        database_id: databaseId,
        page_size: Math.min(Number(pageSize), 100),
      };
      if (sort) queryOptions.sorts = sort;
      if (startCursor) queryOptions.start_cursor = startCursor;
      if (filters.length > 0) {
        queryOptions.filter = filters.length === 1 ? filters[0] : { and: filters };
      }

      const response = await limitedClientCall(domainName, () =>
        notion.databases.query(queryOptions)
      );
      const data = response.results.map(mapPage);

      const result = {
        data,
        pagination: {
          pageSize: queryOptions.page_size,
          hasMore: response.has_more,
          nextCursor: response.next_cursor || null,
        },
      };

      getCache().set(cacheKey, result);
      return result;
    } catch (error) {
      throw mapNotionError(error, label);
    }
  }

  /** Busca registro individual por ID do Notion */
  async function getById(pageId) {
    const { client: notion } = getDomain();
    try {
      const page = await limitedClientCall(domainName, () =>
        notion.pages.retrieve({ page_id: pageId })
      );
      return mapPage(page);
    } catch (error) {
      throw mapNotionError(error, label);
    }
  }

  /** Busca todos os registros paginando até o fim (resultado completo com cache) */
  async function fetchAll() {
    const { client: notion, databaseId } = getDomain();
    const cacheKey = `${domainName}:all`;
    const cached = getCache().get(cacheKey);
    if (cached) return cached;

    try {
      const allItems = [];
      let hasMore = true;
      let startCursor = undefined;

      while (hasMore) {
        const queryOptions = { database_id: databaseId, page_size: 100 };
        if (startCursor) queryOptions.start_cursor = startCursor;

        const response = await limitedClientCall(domainName, () =>
          notion.databases.query(queryOptions)
        );
        response.results.forEach((page) => {
          const item = mapPage(page);
          if (item.name !== 'Sem título') allItems.push(item);
        });
        hasMore = response.has_more;
        startCursor = response.next_cursor;
      }

      getCache().set(cacheKey, allItems);
      return allItems;
    } catch (error) {
      throw mapNotionError(error, label);
    }
  }

  /** Cria registro no Notion e invalida cache */
  async function create(data) {
    const { client: notion, databaseId } = getDomain();
    try {
      const properties = mapProperties(data);
      if (Object.keys(properties).length === 0) {
        properties.Name = { title: [{ text: { content: data.name } }] };
      }

      const result = await limitedClientCall(domainName, () =>
        notion.pages.create({
          parent: { database_id: databaseId },
          properties,
        })
      );

      clearCache(domainName);
      return mapPage(result);
    } catch (error) {
      throw mapNotionError(error, label);
    }
  }

  /** Atualiza registro existente e invalida cache */
  async function update(pageId, data) {
    const { client: notion } = getDomain();
    try {
      const properties = mapProperties(data);
      if (Object.keys(properties).length === 0) {
        throw new Error('Nenhuma propriedade válida para atualizar');
      }

      const result = await limitedClientCall(domainName, () =>
        notion.pages.update({ page_id: pageId, properties })
      );

      clearCache(domainName);
      return mapPage(result);
    } catch (error) {
      throw mapNotionError(error, label);
    }
  }

  /** Arquiva registro (soft delete) e invalida cache */
  async function remove(pageId) {
    const { client: notion } = getDomain();
    try {
      await limitedClientCall(domainName, () =>
        notion.pages.update({ page_id: pageId, archived: true })
      );
      clearCache(domainName);
      return { success: true, id: pageId };
    } catch (error) {
      throw mapNotionError(error, label);
    }
  }

  /** Extrai opções de select/multi_select/status do schema do database Notion */
  async function getOptions() {
    const { client: notion, databaseId } = getDomain();
    const cacheKey = `${domainName}:getOptions`;
    const cached = getCache().get(cacheKey);
    if (cached) return cached;

    try {
      const database = await limitedClientCall(domainName, () =>
        notion.databases.retrieve({ database_id: databaseId })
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
      throw mapNotionError(error, label);
    }
  }

  return { list, getById, fetchAll, create, update, remove, getOptions, getDomain };
}

// ─── Controller Factory ──────────────────────────────────────────────────────

/**
 * Cria 7 handlers Express genéricos com validação Zod e delegação ao service.
 *
 * @param {Object} service - Service retornado por createDomainService()
 * @param {Object} schemas
 * @param {import('zod').ZodObject} schemas.createSchema    - Schema de criação (body)
 * @param {import('zod').ZodObject} schemas.updateSchema    - Schema de atualização (body)
 * @param {import('zod').ZodObject} schemas.idParamSchema   - Schema de parâmetro :id
 * @param {import('zod').ZodObject} schemas.listQuerySchema - Schema de query string para listagem
 * @returns {{ list, getAll, getById, create, update, remove, getOptions }}
 */
export function createDomainController(service, schemas) {
  const { createSchema, updateSchema, idParamSchema, listQuerySchema } = schemas;

  return {
    /** GET / — lista com paginação e filtros */
    async list(req, res) {
      const v = listQuerySchema.safeParse(req.query);
      if (!v.success) return res.status(400).json(formatZodError(v.error));
      res.json(await service.list(v.data));
    },

    /** GET /all — todos os registros sem paginação */
    async getAll(_req, res) {
      const items = await service.fetchAll();
      res.json({ data: items, total: items.length });
    },

    /** GET /:id — busca por ID do Notion */
    async getById(req, res) {
      const v = idParamSchema.safeParse(req.params);
      if (!v.success) return res.status(400).json(formatZodError(v.error));
      res.json(await service.getById(v.data.id));
    },

    /** POST / — cria registro (201) */
    async create(req, res) {
      const v = createSchema.safeParse(req.body);
      if (!v.success) return res.status(400).json(formatZodError(v.error));
      res.status(201).json(await service.create(v.data));
    },

    /** PATCH /:id — atualização parcial (valida params + body) */
    async update(req, res) {
      const pv = idParamSchema.safeParse(req.params);
      if (!pv.success) return res.status(400).json(formatZodError(pv.error));
      const bv = updateSchema.safeParse(req.body);
      if (!bv.success) return res.status(400).json(formatZodError(bv.error));
      res.json(await service.update(pv.data.id, bv.data));
    },

    /** DELETE /:id — soft delete (arquiva no Notion) */
    async remove(req, res) {
      const v = idParamSchema.safeParse(req.params);
      if (!v.success) return res.status(400).json(formatZodError(v.error));
      res.json(await service.remove(v.data.id));
    },

    /** GET /options — opções de select/multi_select/status do schema */
    async getOptions(_req, res) {
      res.json(await service.getOptions());
    },
  };
}

// ─── Routes Factory ──────────────────────────────────────────────────────────

/**
 * Cria roteador Express com 7 rotas REST padrão para um domínio.
 * Ordem: rotas fixas (/all, /options) ANTES de /:id para evitar conflito.
 *
 * @param {Object} controller - Controller retornado por createDomainController()
 * @returns {express.Router}
 */
export function createDomainRoutes(controller) {
  const router = express.Router();

  router.get('/', controller.list);
  router.get('/all', controller.getAll);
  router.get('/options', controller.getOptions);
  router.get('/:id', controller.getById);
  router.post('/', controller.create);
  router.patch('/:id', controller.update);
  router.delete('/:id', controller.remove);

  return router;
}
