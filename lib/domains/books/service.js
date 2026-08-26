import { limitedClientCall } from '../../client.js';
import { createDomainService } from '../factory.js';
import { mapPageToBook, mapBookToNotionProperties } from './mappers.js';

/**
 * Constrói filtros Notion para listagem de livros.
 * Suporta filtro por Status (tipo select), busca textual por Name,
 * e filtro multi-select por "Was read in" (ano de leitura).
 *
 * @param {Object} params - Parâmetros de query validados
 * @param {string} params.status - Filtro por status (ex: "Read", "Reading")
 * @param {string} params.search - Busca textual no título
 * @param {string} [params.wasReadIn] - Filtro por ano de leitura
 * @returns {Array} Array de filtros Notion
 */
function buildFilters({ status, search, wasReadIn } = {}) {
  const filters = [];

  if (status && status !== 'all') {
    filters.push({ property: 'Status', select: { equals: status } });
  }

  if (search?.trim()) {
    filters.push({ property: 'Name', title: { contains: search.trim() } });
  }

  if (wasReadIn) {
    filters.push({ property: 'Was read in', multi_select: { contains: wasReadIn } });
  }

  return filters;
}

/**
 * Service de livros: CRUD genérico via factory + extensões domain-specific.
 * Expõe: list, getById, fetchAll, create, update, remove, getOptions,
 *         getBookStats, appendPageContent, updatePageContent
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
  domainName: 'books',
  label: 'Livro',
  mapPage: mapPageToBook,
  mapProperties: mapBookToNotionProperties,
  buildFilters,
  defaultPageSize: 20,
  sort: [{ property: 'Name', direction: 'ascending' }],
});

// ─── Extensões domain-specific ───────────────────────────────────────────────

/**
 * Anexa blocos de conteúdo ao final de uma página existente.
 * Bloco Notion: https://developers.notion.com/reference/block#block-types
 *
 * @param {string} pageId - ID da página no Notion
 * @param {Array} blocks - Array de blocos Notion para anexar
 * @returns {Object} { blocks: Array, hasChildren: boolean }
 */
export async function appendPageContent(pageId, blocks) {
  const { client: notion } = domain.getDomain();
  const response = await limitedClientCall('books', () =>
    notion.blocks.children.append({ block_id: pageId, children: blocks })
  );
  return { blocks: response.results, hasChildren: response.has_children };
}

/**
 * Substitui todo o conteúdo de uma página: remove blocos existentes e insere novos.
 * Operação serial: deleta bloco a bloco (rate limit do Notion), depois anexa novos.
 *
 * @param {string} pageId - ID da página no Notion
 * @param {Array} blocks - Novos blocos Notion para inserir
 * @returns {Object|{ success: true, message: string }} Blocos inseridos ou mensagem de remoção
 */
export async function updatePageContent(pageId, blocks) {
  const { client: notion } = domain.getDomain();

  // Pagina todos os blocos existentes para removê-los
  const existingBlocks = [];
  let hasMore = true;
  let startCursor = undefined;

  while (hasMore) {
    const opts = { block_id: pageId, page_size: 100 };
    if (startCursor) opts.start_cursor = startCursor;

    const response = await limitedClientCall('books', () => notion.blocks.children.list(opts));
    existingBlocks.push(...response.results);
    hasMore = response.has_more;
    startCursor = response.next_cursor;
  }

  // Deleta blocos sequencialmente (rate limit: 3 req/s por integração)
  for (const block of existingBlocks) {
    await limitedClientCall('books', () => notion.blocks.delete({ block_id: block.id }));
  }

  if (blocks.length === 0) {
    return { success: true, message: 'Conteúdo existente removido' };
  }

  const response = await limitedClientCall('books', () =>
    notion.blocks.children.append({ block_id: pageId, children: blocks })
  );
  return { blocks: response.results };
}

// ─── Estatísticas ────────────────────────────────────────────────────────────

/**
 * Calcula estatísticas agregadas de todos os livros.
 * Inclui: total, status, páginas, ratings, autores, gêneros, leituras por ano.
 *
 * @returns {Object} Estatísticas agregadas
 */
export async function getBookStats() {
  const allBooks = await fetchAllBooks();
  if (allBooks.length === 0) return buildEmptyStats();

  let totalPages = 0;
  let pagesCount = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  const ratingDist = {};
  const authorMap = {};
  const genreMap = {};
  const statusMap = {};
  const yearMap = {};
  const currentYear = String(new Date().getFullYear());
  const currentlyReading = [];

  for (const book of allBooks) {
    if (book.status) {
      statusMap[book.status] = (statusMap[book.status] || 0) + 1;
    }

    if (book.status === 'Read' && book.totalPages) {
      totalPages += book.totalPages;
      pagesCount++;
    }

    if (book.status === 'Read' && book.rate && book.rate !== '❤') {
      ratingDist[book.rate] = (ratingDist[book.rate] || 0) + 1;
      const numeric = extractNumericRating(book.rate);
      if (numeric !== null) {
        ratingSum += numeric;
        ratingCount++;
      }
    }

    if (book.status === 'Read' && book.author?.length) {
      for (const a of book.author) {
        authorMap[a] = (authorMap[a] || 0) + 1;
      }
    }

    if (book.status === 'Read' && book.genres?.length) {
      for (const g of book.genres) {
        genreMap[g] = (genreMap[g] || 0) + 1;
      }
    }

    if (book.status === 'Read' && book.wasReadIn?.length) {
      for (const y of book.wasReadIn) {
        const year = y.trim().slice(-4);
        if (/^\d{4}$/.test(year)) {
          yearMap[year] = (yearMap[year] || 0) + 1;
        }
      }
    }

    if (book.status === 'Reading') {
      currentlyReading.push(book);
    }
  }

  return {
    totalBooks: allBooks.length,
    currentlyReading,
    statusCounts: statusMap,
    totalPagesRead: totalPages,
    averagePagesRead: pagesCount > 0 ? Math.round(totalPages / pagesCount) : 0,
    averageRating: ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1) : '0.0',
    ratingDistribution: ratingDist,
    authorsMostRead: topEntries(authorMap, 10),
    genresDistribution: topEntries(genreMap, 10),
    statsByYear: sortYearDesc(yearMap),
    booksReadInYear: yearMap[currentYear] || 0,
    totalPagesReadInYear: computeYearPages(allBooks, currentYear),
  };
}

// ─── Helpers de estatísticas ─────────────────────────────────────────────────

/** Converte rating formatado (⭐) ou numeral para valor numérico */
function extractNumericRating(rate) {
  const stars = (rate || '').match(/⭐/g);
  if (stars) return stars.length;
  const n = parseFloat(rate);
  return isNaN(n) ? null : n;
}

/** Retorna top N entradas de um mapa ordenado por frequência decrescente */
function topEntries(map, limit) {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, count]) => ({ [isNaN(key) ? 'name' : 'value']: key, count }));
}

/** Ordena anos em ordem decrescente */
function sortYearDesc(yearMap) {
  return Object.entries(yearMap)
    .map(([year, count]) => ({ year: parseInt(year), count }))
    .sort((a, b) => b.year - a.year);
}

/** Soma total de páginas lidas em um ano específico */
function computeYearPages(books, year) {
  return books
    .filter((b) => b.status === 'Read' && b.wasReadIn?.includes(year) && b.totalPages)
    .reduce((sum, b) => sum + b.totalPages, 0);
}

/** Estrutura de estatísticas vazia quando não há livros */
function buildEmptyStats() {
  return {
    totalBooks: 0,
    currentlyReading: [],
    statusCounts: {},
    totalPagesRead: 0,
    averagePagesRead: 0,
    averageRating: '0.0',
    ratingDistribution: {},
    authorsMostRead: [],
    genresDistribution: [],
    statsByYear: [],
    booksReadInYear: 0,
    totalPagesReadInYear: 0,
  };
}
