// Service de livros: CRUD via factory, filtros de listagem e estatísticas.
import { limited_client_call } from '../../client.js';
import { create_domain_service } from '../factory.js';
import { ValidationError } from '../../errors.js';
import { map_page_to_book, map_book_to_notion_properties } from './mappers.js';

// Propriedade Notion de cada modo de busca
const SEARCH_PROPERTY = { title: 'Name', author: 'Author', genre: 'Genres' };

// Opções de um multi_select cujo nome contém o termo (ignora maiúsculas). O
// `contains` do Notion é por igualdade: sem a pré-filtragem, "fant" não acha "Fantasia".
async function match_options(chave, termo) {
  const opcoes = (await get_options())[chave] || [];
  const alvo = termo.toLowerCase();
  return opcoes.filter((o) => o.toLowerCase().includes(alvo));
}

// Constrói filtros Notion: status (select), busca textual em Name/Author/Genres,
// ano de leitura e gêneros. Gêneros formam OR e são validados contra as opções
// reais (sem isso o Notion devolve 400 em inglês para gênero inexistente).
async function build_filters({ status, search, searchBy = 'title', wasReadIn, genres } = {}) {
  const filters = [];

  if (status && status !== 'all') {
    filters.push({ property: 'Status', select: { equals: status } });
  }

  const termo = search?.trim();
  if (termo) {
    const property = SEARCH_PROPERTY[searchBy];

    // Name é title: `contains` já casa por substring
    if (property === 'Name') {
      filters.push({ property: 'Name', title: { contains: termo } });
    } else {
      // `or` vazio é rejeitado pelo Notion; o list() evita chegar aqui sem correspondência
      const casadas = await match_options(property, termo);

      filters.push({
        or: casadas.map((o) => ({ property, multi_select: { contains: o } })),
      });
    }
  }

  if (wasReadIn) {
    filters.push({ property: 'Was read in', multi_select: { contains: wasReadIn } });
  }

  if (genres?.length) {
    const validos = (await get_options()).Genres || [];
    const desconhecidos = genres.filter((g) => !validos.includes(g));

    if (desconhecidos.length > 0) {
      throw new ValidationError(
        `Gênero inválido: ${desconhecidos.join(', ')}. Válidos: ${validos.join(', ')}`
      );
    }

    filters.push({
      or: genres.map((g) => ({ property: 'Genres', multi_select: { contains: g } })),
    });
  }

  return filters;
}

// Service de livros: CRUD genérico via factory + extensões próprias do domínio
// (list com atalho, get_book_stats, append/update de conteúdo de página).
const base_service = create_domain_service({
  domain_name: 'books',
  label: 'Livro',
  map_page: map_page_to_book,
  map_properties: map_book_to_notion_properties,
  build_filters,
  default_page_size: 20,
  sort: [{ property: 'Name', direction: 'ascending' }],
  title_field: 'title',
});

export const { get_by_id, fetch_all, create, update, remove, get_options, get_domain } =
  base_service;

// list() com atalho: busca por autor/gênero sem opção correspondente devolve
// página vazia em vez de mandar um `or: []` que o Notion rejeita com 400.
export async function list(options = {}) {
  const { search, searchBy = 'title', pageSize = 20 } = options;
  const termo = search?.trim();
  const property = SEARCH_PROPERTY[searchBy];

  if (termo && property && property !== 'Name') {
    if ((await match_options(property, termo)).length === 0) {
      return {
        data: [],
        pagination: { pageSize: Math.min(Number(pageSize), 100), hasMore: false, nextCursor: null },
      };
    }
  }

  return base_service.list(options);
}

// Anexa blocos de conteúdo ao final de uma página do Notion.
export async function append_page_content(page_id, blocks) {
  const { client: notion } = get_domain();
  const response = await limited_client_call('books', () =>
    notion.blocks.children.append({ block_id: page_id, children: blocks })
  );
  return { blocks: response.results, hasChildren: response.has_children };
}

// Substitui todo o conteúdo da página: remove blocos existentes (serial, por
// causa do rate limit) e anexa os novos.
export async function update_page_content(page_id, blocks) {
  const { client: notion } = get_domain();

  // Pagina todos os blocos existentes para removê-los
  const existing_blocks = [];
  let has_more = true;
  let startCursor = undefined;

  while (has_more) {
    const opts = { block_id: page_id, page_size: 100 };
    if (startCursor) opts.start_cursor = startCursor;

    const response = await limited_client_call('books', () => notion.blocks.children.list(opts));
    existing_blocks.push(...response.results);
    has_more = response.has_more;
    startCursor = response.next_cursor;
  }

  // Deleta blocos sequencialmente (rate limit: 3 req/s por integração)
  for (const block of existing_blocks) {
    await limited_client_call('books', () => notion.blocks.delete({ block_id: block.id }));
  }

  if (blocks.length === 0) {
    return { success: true, message: 'Conteúdo existente removido' };
  }

  const response = await limited_client_call('books', () =>
    notion.blocks.children.append({ block_id: page_id, children: blocks })
  );
  return { blocks: response.results };
}

// ─── Estatísticas ────────────────────────────────────────────────────────────

// Estatísticas agregadas de todos os livros (total, status, páginas, ratings,
// autores, gêneros e leituras por ano).
export async function get_book_stats() {
  const all_books = await fetch_all();
  if (all_books.length === 0) return build_empty_stats();

  let total_pages = 0;
  let pages_count = 0;
  let rating_sum = 0;
  let rating_count = 0;
  const rating_dist = {};
  const author_map = {};
  const genre_map = {};
  const status_map = {};
  const year_map = {};
  const current_year = String(new Date().getFullYear());
  const currently_reading = [];

  for (const book of all_books) {
    if (book.status) {
      status_map[book.status] = (status_map[book.status] || 0) + 1;
    }

    if (book.status === 'Read' && book.pages?.totalPages) {
      total_pages += book.pages.totalPages;
      pages_count++;
    }

    if (book.status === 'Read' && book.rate && book.rate !== '❤') {
      rating_dist[book.rate] = (rating_dist[book.rate] || 0) + 1;
      const numeric = extract_numeric_rating(book.rate);
      if (numeric !== null) {
        rating_sum += numeric;
        rating_count++;
      }
    }

    if (book.status === 'Read' && book.author?.length) {
      for (const a of book.author) {
        author_map[a] = (author_map[a] || 0) + 1;
      }
    }

    if (book.status === 'Read' && book.genres?.length) {
      for (const g of book.genres) {
        genre_map[g] = (genre_map[g] || 0) + 1;
      }
    }

    if (book.status === 'Read' && book.wasReadIn?.length) {
      for (const y of book.wasReadIn) {
        const year = y.trim().slice(-4);
        if (/^\d{4}$/.test(year)) {
          year_map[year] = (year_map[year] || 0) + 1;
        }
      }
    }

    if (book.status === 'Reading') {
      currently_reading.push(book);
    }
  }

  return {
    totalBooks: all_books.length,
    currentlyReading: currently_reading,
    statusCounts: status_map,
    totalPagesRead: total_pages,
    averagePagesRead: pages_count > 0 ? Math.round(total_pages / pages_count) : 0,
    averageRating: rating_count > 0 ? (rating_sum / rating_count).toFixed(1) : '0.0',
    ratingDistribution: rating_dist,
    authorsMostRead: top_entries(author_map, 10),
    genresDistribution: top_entries(genre_map),
    statsByYear: sort_year_desc(year_map),
    booksReadInYear: year_map[current_year] || 0,
    totalPagesReadInYear: compute_year_pages(all_books, current_year),
  };
}

// ─── Helpers de estatísticas ─────────────────────────────────────────────────

/** Converte rating formatado (⭐) ou numeral para valor numérico */
function extract_numeric_rating(rate) {
  const stars = (rate || '').match(/⭐/g);
  if (stars) return stars.length;
  const n = parseFloat(rate);
  return isNaN(n) ? null : n;
}

/** Entradas de um mapa por frequência decrescente; sem `limit`, devolve todas */
function top_entries(map, limit) {
  const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]);
  const limited = limit === undefined ? sorted : sorted.slice(0, limit);
  return limited.map(([key, count]) => ({ [isNaN(key) ? 'name' : 'value']: key, count }));
}

/** Ordena anos em ordem decrescente */
function sort_year_desc(year_map) {
  return Object.entries(year_map)
    .map(([year, count]) => ({ year: parseInt(year), count }))
    .sort((a, b) => b.year - a.year);
}

/** Soma total de páginas lidas em um ano específico */
function compute_year_pages(books, year) {
  return books
    .filter((b) => b.status === 'Read' && b.wasReadIn?.includes(year) && b.pages?.totalPages)
    .reduce((sum, b) => sum + b.pages.totalPages, 0);
}

/** Estrutura de estatísticas vazia quando não há livros */
function build_empty_stats() {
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

// Livros com data de término (startEnd.end) no ano informado, ordenados por
// data de término decrescente, com paginação por offset.
export async function get_books_finished_this_year(year, options = {}) {
  const all_books = await fetch_all();
  const target_year = Number(year);
  const page_size = options.pageSize || 20;

  const finished = [];

  for (const book of all_books) {
    const start_end = book.startEnd;

    const end_date = start_end?.end || null;
    if (!end_date) continue;

    const end_year = new Date(end_date).getFullYear();
    if (end_year !== target_year) continue;

    finished.push(book);
  }

  finished.sort((a, b) => {
    const date_a = a.startEnd?.end || a.startEnd?.start || '';
    const date_b = b.startEnd?.end || b.startEnd?.start || '';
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
