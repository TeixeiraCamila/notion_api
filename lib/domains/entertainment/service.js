import { createDomainService } from '../factory.js';
import { mapPageToEntertainment, mapEntertainmentToNotionProperties } from './mappers.js';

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
function buildFilters({ status, search, studios, tags } = {}) {
  const filters = [];

  if (status && status !== 'all') {
    filters.push({ property: 'Status', status: { equals: status } });
  }

  if (search?.trim()) {
    filters.push({ or: [{ property: 'Name', title: { contains: search.trim() } }] });
  }

  if (studios?.trim()) {
    const studiosArray = studios
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of studiosArray) {
      filters.push({ property: 'Studios/Streaming', multi_select: { contains: s } });
    }
  }

  if (tags?.trim()) {
    const tagsArray = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    for (const t of tagsArray) {
      filters.push({ property: 'Genres/Tags', multi_select: { contains: t } });
    }
  }

  return filters;
}

/**
 * Service de entretenimento: CRUD genérico via factory.
 * Expõe: list, getById, fetchAll, create, update, remove, getOptions
 */
export const {
  list,
  getById,
  fetchAll,
  create,
  update,
  remove,
  getOptions,
} = createDomainService({
  domainName: 'entertainment',
  label: 'Entretenimento',
  mapPage: mapPageToEntertainment,
  mapProperties: mapEntertainmentToNotionProperties,
  buildFilters,
  defaultPageSize: 100,
});
