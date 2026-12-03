// Factory genérica de domínios: gera service, controller e routes a partir de
// config declarativa (mappers, filtros, schemas e extensões) — elimina a duplicação
// entre books e entertainment.
import express from 'express';
import { get_client, get_cache, clear_cache, limited_client_call } from '../client.js';
import { map_notion_error, NotFoundError } from '../errors.js';
import { format_zod_error } from './shared/validation.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Gera a chave de cache a partir dos parâmetros de consulta
// (ex: { status: 'Read', search: 'dune' } → "status_Read_search_dune").
function build_cache_key(options) {
  return Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}_${v}`)
    .join('_');
}

// Normaliza um id do Notion: remove hífens e baixa a caixa, pois o env pode
// trazer o database id sem hífens enquanto a API responde com hífens.
function normalize_notion_id(value) {
  return typeof value === 'string' ? value.replace(/-/g, '').toLowerCase() : '';
}

// Garante que a página pertence ao database do domínio. Sem isso, qualquer
// página visível para a integração pode ser lida ou arquivada por id. Responde
// 404 em vez de 403 para não revelar a existência de páginas fora do domínio.
function assert_page_ownership(page, database_id, resource) {
  const parent = page.parent;
  const belongs =
    parent?.type === 'database_id' &&
    normalize_notion_id(parent.database_id) === normalize_notion_id(database_id);
  if (!belongs) throw new NotFoundError(resource);
}

// ─── Service Factory ─────────────────────────────────────────────────────────

// Cria o service CRUD genérico de um domínio. Da config entram mappers, filtros,
// page size, ordenação e resolução do database (get_database_id, para
// multi-database como finances); build_filters pode ser async.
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

  /** Recupera a página e confirma que o parent é o database deste domínio */
  async function retrieve_owned_page(notion, page_id) {
    const databaseId = await resolve_database();
    const page = await limited_client_call(domain_name, () =>
      notion.pages.retrieve({ page_id: page_id })
    );
    assert_page_ownership(page, databaseId, label);
    // Página arquivada/lixeira: Notion ainda recupera por id, mas o recurso foi removido
    if (page.archived || page.in_trash) throw new NotFoundError(label);
    return page;
  }

  // Lista registros com filtros (build_filters), paginação e cache por consulta.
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

  /** Busca registro individual por ID do Notion, validando o parent */
  async function get_by_id(page_id) {
    const { client: notion } = get_domain();
    try {
      const page = await retrieve_owned_page(notion, page_id);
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

  /** Atualiza registro existente (após validar o parent) e invalida cache */
  async function update(page_id, data) {
    const { client: notion } = get_domain();
    try {
      const properties = map_properties(data);
      if (Object.keys(properties).length === 0) {
        throw new Error('Nenhuma propriedade válida para atualizar');
      }

      await retrieve_owned_page(notion, page_id);

      const result = await limited_client_call(domain_name, () =>
        notion.pages.update({ page_id: page_id, properties })
      );

      clear_cache(domain_name);
      return map_page(result);
    } catch (error) {
      throw map_notion_error(error, label);
    }
  }

  /** Arquiva registro (exclusão lógica, após validar o parent) e invalida cache */
  async function remove(page_id) {
    const { client: notion } = get_domain();
    try {
      await retrieve_owned_page(notion, page_id);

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

// Cria os 7 handlers Express genéricos com validação Zod e delegação ao service.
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

// Cria o roteador Express com as rotas REST padrão. Fixas (/, /all, /options) e
// extras entram antes de /:id; os write_middlewares (ex: require_auth) são aplicados
// já aqui — registrar depois não funciona, o Express casa a primeira camada do path.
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
