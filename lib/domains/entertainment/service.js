import { create_domain_service } from '../factory.js';
import { map_page_to_entertainment, map_entertainment_to_notion_properties } from './mappers.js';

/**
 * Constrói filtros Notion para listagem de entretenimento.
 * Suporta filtro por Status (tipo status), busca textual por Name,
 * e filtros multi-select para Studios/Streaming e Genres/Tags.
 *
 * @param {Object} params - Parâmetros de query validados
 * @param {string} params.status - Filtro por status (ex: "Assistindo", "Completo")
 * @param {string} params.search - Busca textual no título
 * @param {string} [params.studios] - Filtro por studios/streaming (separados por vírgula)
 * @param {string} [params.tags] - Filtro por gêneros/tags (separados por vírgula)
 * @returns {Array} Array de filtros Notion
 */
function build_filters({ status, search, studios, tags } = {}) {
  const filters = [];

  if (status && status !== 'all') {
    filters.push({ property: 'Status', status: { equals: status } });
  }

  if (search?.trim()) {
    filters.push({ or: [{ property: 'Name', title: { contains: search.trim() } }] });
  }

  if (studios?.trim()) {
    const studios_array = studios
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of studios_array) {
      filters.push({ property: 'Studios/Streaming', multi_select: { contains: s } });
    }
  }

  if (tags?.trim()) {
    const tags_array = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    for (const t of tags_array) {
      filters.push({ property: 'Genres/Tags', multi_select: { contains: t } });
    }
  }

  return filters;
}

/**
 * Service de entretenimento: CRUD genérico via factory.
 * Expõe: list, get_by_id, fetch_all, create, update, remove, get_options
 */
export const { list, get_by_id, fetch_all, create, update, remove, get_options } =
  create_domain_service({
    domain_name: 'entertainment',
    label: 'Entretenimento',
    map_page: map_page_to_entertainment,
    map_properties: map_entertainment_to_notion_properties,
    build_filters,
    default_page_size: 100,
  });
