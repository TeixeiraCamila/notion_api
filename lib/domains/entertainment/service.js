import { create_domain_service } from '../factory.js';
import { map_page_to_entertainment, map_entertainment_to_notion_properties } from './mappers.js';
import { AppError, ValidationError } from '../../errors.js';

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
 * Expõe: list, get_by_id, fetch_all, create, update, remove, get_options, update_status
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

/**
 * Define o Status de um item, aceitando só nomes existentes na propriedade Status do Notion.
 * Validação dinâmica via get_options (cacheado) para que nenhum front dependa de lista fixa.
 */
export async function update_status(page_id, status) {
  // A chave é 'Status' com maiúscula: get_options usa o nome da propriedade no Notion
  const valid_statuses = (await get_options()).Status;

  // Status ausente no schema é configuração errada do servidor, não erro do chamador
  if (!Array.isArray(valid_statuses) || valid_statuses.length === 0) {
    throw new AppError('Propriedade Status não encontrada no database de entretenimento', 500);
  }

  if (!valid_statuses.includes(status)) {
    throw new ValidationError(
      `Status inválido: "${status}". Valores aceitos: ${valid_statuses.join(', ')}`
    );
  }

  return update(page_id, { status });
}

/**
 * Obtém itens de entretenimento com data de término no ano informado.
 * Considera apenas registros que possuem data de término (date.end) preenchida
 * e com ano igual ao informado. Ordena por data de término decrescente.
 *
 * @param {number} year - Ano a filtrar
 * @param {Object} options - Opções de paginação
 * @param {number} [options.pageSize=100] - Tamanho da página
 * @param {string} [options.startCursor] - Cursor para paginação (offset-based)
 * @returns {Object} Resultado paginado
 */
export async function get_entertainment_finished_this_year(year, options = {}) {
  const all_items = await fetch_all();
  const target_year = Number(year);
  const page_size = options.pageSize || 100;

  const finished = [];

  for (const item of all_items) {
    const date_obj = item.date;

    const end_date = date_obj?.end || null;
    if (!end_date) continue;

    const end_year = new Date(end_date).getFullYear();
    if (end_year !== target_year) continue;

    finished.push(item);
  }

  finished.sort((a, b) => {
    const date_a = a.date?.end || a.date?.start || '';
    const date_b = b.date?.end || b.date?.start || '';
    return new Date(date_b) - new Date(date_a);
  });

  let start_index = 0;
  if (options.startCursor) {
    const parsed = parseInt(options.startCursor, 10);
    if (!isNaN(parsed) && parsed >= 0) {
      start_index = parsed;
    }
  }

  const results = finished.slice(start_index, start_index + page_size);
  const next_index = start_index + results.length;
  const has_more = next_index < finished.length;
  const next_cursor = has_more ? String(next_index) : null;

  return {
    results,
    has_more,
    next_cursor,
    total_count: finished.length,
    year: target_year,
  };
}
