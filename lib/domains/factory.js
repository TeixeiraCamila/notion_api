/**
 * Factory genérica de domínios — elimina duplicação entre books e entertainment.
 *
 * Gera 3 camadas a partir de configuração declarativa:
 *   1. create_domain_service  → CRUD completo no Notion (list, get_by_id, fetch_all, create, update, remove, get_options)
 *   2. create_domain_controller → 7 handlers Express com validação Zod
 *   3. create_domain_routes → 7 rotas REST padrão
 *
 * Cada domínio fornece:
 *   - config: domain_name, label, mappers, build_filters, default_page_size, sort
 *   - schemas: create, update, id_param, list_query (Zod)
 *   - extensões: handlers/rotas extras (ex: get_book_stats)
 */
import express from 'express';
import { get_client, get_cache, clear_cache, limited_client_call } from '../client.js';
import { map_notion_error } from '../errors.js';
import { format_zod_error } from './shared/validation.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Gera chave de cache a partir dos parâmetros de consulta.
 * Ex: { status: 'Read', search: 'dune' } → "status_Read_search_dune"
 *
 * @param {Object} options - Parâmetros de query
 * @returns {string} Chave de cache única
 */
function build_cache_key(options) {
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
 * @param {string}   config.domain_name     - Chave do domínio (ex: 'books')
 * @param {string}   [config.resource]      - Recurso dentro do domínio (ex: 'expenses').
 *   Entra no prefixo das chaves de cache; sem ele o prefixo é só domain_name.
 * @param {string}   config.label          - Nome legível para mensagens (ex: 'Livro')
 * @param {Function} config.map_page        - Mapper Notion page → objeto do app
 * @param {Function} config.map_properties  - Mapper objeto do app → propriedades Notion
 * @param {Function} config.get_database_id - (async) id do database deste recurso.
 *   Necessário em domínios multi-database (ex: finances): a env aponta para a raiz,
 *   e cada recurso resolve o próprio database via discovery.
 * @param {Function} config.build_filters   - Recebe params de query, retorna array de filtros Notion.
 *   Pode ser async: a factory faz await, então domínio que precise checar o schema do
 *   database antes de filtrar (ex: validar gênero) já pode consultar o Notion.
 * @param {number}   [config.default_page_size=20] - PageSize padrão para list()
 * @param {Array}    [config.sort]         - Ordenação Notion (ex: [{ property: 'Name', direction: 'ascending' }])
 * @param {string}   [config.title_field='name'] - Nome do campo de título no objeto do app
 * @param {string}   [config.notion_title_property='Name'] - Nome da propriedade title no database Notion
 * @returns {{ list, get_by_id, fetch_all, create, update, remove, get_options, get_domain }}
 */
export function create_domain_service(config) {
  const {
    domain_name,
    resource,
    label,
    map_page,
    map_properties,
    get_database_id,
    build_filters,
    default_page_size = 20,
    sort,
    title_field = 'name',
    notion_title_property = 'Name',
  } = config;

  // Chaves de cache por recurso para não colidirem num domínio multi-database
  const cache_prefix = resource ? `${domain_name}:${resource}` : domain_name;

  /** Obtém cliente Notion e databaseId; lança erro se domínio não configurado */
  function get_domain() {
    const domain = get_client(domain_name);
    if (!domain) throw new Error(`Domínio ${domain_name} não configurado no .env`);
    return domain;
  }

  /** Resolve o database deste recurso: via get_database_id (async) ou o padrão do domínio */
  async function resolve_database() {
    const { databaseId } = get_domain();
    return get_database_id ? await get_database_id() : databaseId;
  }

  /**
   * Lista registros com filtros, paginação e cache.
   * Filtros são construídos por build_filters() — cada domínio define seus próprios filtros.
   */
  async function list(options = {}) {
    const { client: notion } = get_domain();
    const databaseId = await resolve_database();
    const cache_key = `${cache_prefix}:list_${build_cache_key(options)}`;
    const cached = get_cache().get(cache_key);
    if (cached) return cached;

    const {
      pageSize = default_page_size,
      startCursor = undefined,
      search = '',
      status = 'all',
      ...rest
    } = options;

    try {
      const filters = await build_filters({ status, search, ...rest });

      const query_options = {
        database_id: databaseId,
        page_size: Math.min(Number(pageSize), 100),
      };
      if (sort) query_options.sorts = sort;
      if (startCursor) query_options.start_cursor = startCursor;
      if (filters.length > 0) {
        query_options.filter = filters.length === 1 ? filters[0] : { and: filters };
      }

      const response = await limited_client_call(domain_name, () =>
        notion.databases.query(query_options)
      );
      const data = response.results.map(map_page);

      const result = {
        data,
        pagination: {
          pageSize: query_options.page_size,
          hasMore: response.has_more,
          nextCursor: response.next_cursor || null,
        },
      };

      get_cache().set(cache_key, result);
      return result;
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  /** Busca registro individual por ID do Notion */
  async function get_by_id(page_id) {
    const { client: notion } = get_domain();
    try {
      const page = await limited_client_call(domain_name, () =>
        notion.pages.retrieve({ page_id: page_id })
      );
      return map_page(page);
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  /** Busca todos os registros paginando até o fim (resultado completo com cache) */
  async function fetch_all() {
    const { client: notion } = get_domain();
    const databaseId = await resolve_database();
    const cache_key = `${cache_prefix}:all`;
    const cached = get_cache().get(cache_key);
    if (cached) return cached;

    try {
      const all_items = [];
      let has_more = true;
      let startCursor = undefined;

      while (has_more) {
        const query_options = { database_id: databaseId, page_size: 100 };
        if (startCursor) query_options.start_cursor = startCursor;

        const response = await limited_client_call(domain_name, () =>
          notion.databases.query(query_options)
        );
        response.results.forEach((page) => {
          const item = map_page(page);
          if (item[title_field] !== 'Sem título') all_items.push(item);
        });
        has_more = response.has_more;
        startCursor = response.next_cursor;
      }

      get_cache().set(cache_key, all_items);
      return all_items;
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  /** Cria registro no Notion e invalida cache */
  async function create(data) {
    const { client: notion } = get_domain();
    const databaseId = await resolve_database();
    try {
      const properties = map_properties(data);
      if (Object.keys(properties).length === 0) {
        properties[notion_title_property] = {
          title: [{ text: { content: data[title_field] } }],
        };
      }

      const result = await limited_client_call(domain_name, () =>
        notion.pages.create({
          parent: { database_id: databaseId },
          properties,
        })
      );

      clear_cache(domain_name);
      return map_page(result);
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  /** Atualiza registro existente e invalida cache */
  async function update(page_id, data) {
    const { client: notion } = get_domain();
    try {
      const properties = map_properties(data);
      if (Object.keys(properties).length === 0) {
        throw new Error('Nenhuma propriedade válida para atualizar');
      }

      const result = await limited_client_call(domain_name, () =>
        notion.pages.update({ page_id: page_id, properties })
      );

      clear_cache(domain_name);
      return map_page(result);
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  /** Arquiva registro (exclusão lógica) e invalida cache */
  async function remove(page_id) {
    const { client: notion } = get_domain();
    try {
      await limited_client_call(domain_name, () =>
        notion.pages.update({ page_id: page_id, archived: true })
      );
      clear_cache(domain_name);
      return { success: true, id: page_id };
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  /** Extrai opções de select/multi_select/status do schema do database Notion */
  async function get_options() {
    const { client: notion } = get_domain();
    const databaseId = await resolve_database();
    const cache_key = `${cache_prefix}:get_options`;
    const cached = get_cache().get(cache_key);
    if (cached) return cached;

    try {
      const database = await limited_client_call(domain_name, () =>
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

      get_cache().set(cache_key, options);
      return options;
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  return { list, get_by_id, fetch_all, create, update, remove, get_options, get_domain };
}

// ─── Controller Factory ──────────────────────────────────────────────────────

/**
 * Cria 7 handlers Express genéricos com validação Zod e delegação ao service.
 *
 * @param {Object} service - Service retornado por create_domain_service()
 * @param {Object} schemas
 * @param {import('zod').ZodObject} schemas.create_schema    - Schema de criação (body)
 * @param {import('zod').ZodObject} schemas.update_schema    - Schema de atualização (body)
 * @param {import('zod').ZodObject} schemas.id_param_schema   - Schema de parâmetro :id
 * @param {import('zod').ZodObject} schemas.list_query_schema - Schema de query string para listagem
 * @returns {{ list, get_all, get_by_id, create, update, remove, get_options }}
 */
export function create_domain_controller(service, schemas) {
  const { create_schema, update_schema, id_param_schema, list_query_schema } = schemas;

  return {
    /** GET / — lista com paginação e filtros */
    async list(req, res) {
      const v = list_query_schema.safeParse(req.query);
      if (!v.success) return res.status(400).json(format_zod_error(v.error));
      res.json(await service.list(v.data));
    },

    /** GET /all — todos os registros sem paginação */
    async get_all(_req, res) {
      const items = await service.fetch_all();
      res.json({ data: items, total: items.length });
    },

    /** GET /:id — busca por ID do Notion */
    async get_by_id(req, res) {
      const v = id_param_schema.safeParse(req.params);
      if (!v.success) return res.status(400).json(format_zod_error(v.error));
      res.json(await service.get_by_id(v.data.id));
    },

    /** POST / — cria registro (201) */
    async create(req, res) {
      const v = create_schema.safeParse(req.body);
      if (!v.success) return res.status(400).json(format_zod_error(v.error));
      res.status(201).json(await service.create(v.data));
    },

    /** PATCH /:id — atualização parcial (valida params + body) */
    async update(req, res) {
      const pv = id_param_schema.safeParse(req.params);
      if (!pv.success) return res.status(400).json(format_zod_error(pv.error));
      const bv = update_schema.safeParse(req.body);
      if (!bv.success) return res.status(400).json(format_zod_error(bv.error));
      res.json(await service.update(pv.data.id, bv.data));
    },

    /** DELETE /:id — exclusão lógica (arquiva no Notion) */
    async remove(req, res) {
      const v = id_param_schema.safeParse(req.params);
      if (!v.success) return res.status(400).json(format_zod_error(v.error));
      res.json(await service.remove(v.data.id));
    },

    /** GET /options — opções de select/multi_select/status do schema */
    async get_options(_req, res) {
      res.json(await service.get_options());
    },
  };
}

// ─── Routes Factory ──────────────────────────────────────────────────────────

/**
 * Cria roteador Express com 7 rotas REST padrão para um domínio.
 * Ordem: rotas fixas (/all, /options) e extras ANTES de /:id para evitar conflito.
 *
 * As escritas recebem write_middlewares já na criação. Reescrever router.post(...) depois
 * NÃO funciona: o Express casa a primeira camada registrada, então a proteção passada
 * aqui seria inalcançável.
 *
 * @param {Object} controller - Controller retornado por create_domain_controller()
 * @param {Object} [options]
 * @param {Object} [options.extra_get_routes={}] - Mapa { path: handler } de rotas GET fixas
 *   registradas antes de /:id (ex: { '/stats': controller.get_stats })
 * @param {Array<Function>} [options.write_middlewares=[]] - Middlewares aplicados a
 *   POST /, PATCH /:id e DELETE /:id (ex: [require_auth])
 * @param {boolean} [options.read_only=false] - Não registra POST/PATCH/DELETE
 *   (útil para databases que a API só lê, ex: accounts/categories em finances)
 * @returns {express.Router}
 */
export function create_domain_routes(controller, options = {}) {
  const { extra_get_routes = {}, write_middlewares = [], read_only = false } = options;
  const router = express.Router();

  router.get('/', controller.list);
  router.get('/all', controller.get_all);
  router.get('/options', controller.get_options);
  // Rotas GET fixas extras antes de /:id, senão o path cai no parâmetro :id
  for (const [path, handler] of Object.entries(extra_get_routes)) {
    router.get(path, handler);
  }
  router.get('/:id', controller.get_by_id);
  if (!read_only) {
    router.post('/', ...write_middlewares, controller.create);
    router.patch('/:id', ...write_middlewares, controller.update);
    router.delete('/:id', ...write_middlewares, controller.remove);
  }

  return router;
}
