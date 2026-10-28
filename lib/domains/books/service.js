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

// Agrega métricas de um grupo de livros: totais, médias e distribuições de
// páginas, notas, autores, gêneros, formatos, status, conclusão por mês e
// duração da leitura. Base de /stats (só livros lidos) e /finished-this-year.
function aggregate_book_stats(livros) {
  let total_pages = 0;
  let pages_count = 0;
  let rating_sum = 0;
  let rating_count = 0;
  let reading_days_sum = 0;
  let reading_days_count = 0;
  const rating_dist = {};
  const author_map = {};
  const genre_map = {};
  const format_map = {};
  const status_map = {};
  const month_map = {};
  let i_have_copy = 0;
  let longest = null;

  for (const book of livros) {
    if (book.status) {
      status_map[book.status] = (status_map[book.status] || 0) + 1;
    }

    if (book.pages?.totalPages) {
      total_pages += book.pages.totalPages;
      pages_count++;
      if (!longest || book.pages.totalPages > longest.pages) {
        longest = { id: book.id, title: book.title, pages: book.pages.totalPages };
      }
    }

    if (book.rate && book.rate !== '❤') {
      rating_dist[book.rate] = (rating_dist[book.rate] || 0) + 1;
      const numeric = extract_numeric_rating(book.rate);
      if (numeric !== null) {
        rating_sum += numeric;
        rating_count++;
      }
    }

    for (const a of book.author || []) author_map[a] = (author_map[a] || 0) + 1;
    for (const g of book.genres || []) genre_map[g] = (genre_map[g] || 0) + 1;
    for (const t of book.type || []) format_map[t] = (format_map[t] || 0) + 1;

    if (book.iHaveCopy) i_have_copy++;

    // Mês de conclusão (AAAA-MM) da data de término, para gráfico anual
    if (book.startEnd?.end) {
      const month = book.startEnd.end.slice(0, 7);
      month_map[month] = (month_map[month] || 0) + 1;
    }

    const days = reading_days(book.startEnd);
    if (days !== null) {
      reading_days_sum += days;
      reading_days_count++;
    }
  }

  return {
    totalBooks: livros.length,
    totalPagesRead: total_pages,
    booksWithPages: pages_count,
    averagePagesRead: pages_count > 0 ? Math.round(total_pages / pages_count) : 0,
    averageRating: rating_count > 0 ? (rating_sum / rating_count).toFixed(1) : '0.0',
    booksWithRating: rating_count,
    ratingDistribution: rating_dist,
    authorsMostRead: top_entries(author_map, 10),
    genresDistribution: top_entries(genre_map),
    formatCounts: top_entries(format_map),
    statusCounts: status_map,
    monthlyFinished: sort_month_asc(month_map),
    iHaveCopyCount: i_have_copy,
    longestBook: longest,
    averageReadingDays:
      reading_days_count > 0 ? Math.round(reading_days_sum / reading_days_count) : null,
  };
}

// Dias corridos entre início e fim da leitura; null quando falta uma das datas
// ou o intervalo é inválido (dados do Notion não são confiáveis).
function reading_days(date_range) {
  const start = date_range?.start;
  const end = date_range?.end;
  if (!start || !end) return null;
  const days = (new Date(end) - new Date(start)) / 86_400_000;
  return days >= 0 ? Math.round(days) : null;
}

// Conclusões por mês em ordem crescente: [{ month: '2026-01', count }]
function sort_month_asc(map) {
  return Object.entries(map)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ month, count }));
}

// Estatísticas agregadas de todos os livros (total, status, páginas, ratings,
// autores, gêneros e leituras por ano).
export async function get_book_stats() {
  const all_books = await fetch_all();
  if (all_books.length === 0) return build_empty_stats();

  const year_map = {};
  const current_year = String(new Date().getFullYear());
  const currently_reading = [];

  // statusCounts cobre todos os livros; as demais métricas só os lidos
  const { statusCounts } = aggregate_book_stats(all_books);
  const read_books = all_books.filter((book) => book.status === 'Read');
  const read_stats = aggregate_book_stats(read_books);

  for (const book of read_books) {
    if (book.wasReadIn?.length) {
      for (const y of book.wasReadIn) {
        const year = y.trim().slice(-4);
        if (/^\d{4}$/.test(year)) {
          year_map[year] = (year_map[year] || 0) + 1;
        }
      }
    }
  }

  for (const book of all_books) {
    if (book.status === 'Reading') {
      currently_reading.push(book);
    }
  }

  return {
    totalBooks: all_books.length,
    currentlyReading: currently_reading,
    statusCounts,
    totalPagesRead: read_stats.totalPagesRead,
    averagePagesRead: read_stats.averagePagesRead,
    averageRating: read_stats.averageRating,
    ratingDistribution: read_stats.ratingDistribution,
    authorsMostRead: read_stats.authorsMostRead,
    genresDistribution: read_stats.genresDistribution,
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

// Books with end date (startEnd.end) in the given year, sorted by end date desc,
// with offset pagination. Also returns aggregated stats for the whole year.
export async function get_books_finished_this_year(year, options = {}) {
  const all_books = await fetch_all();
  const target_year = Number(year);
  const page_size = options.pageSize || 20;
  const include_all = options.includeAll === true;
  const with_stats = options.withStats !== false;

  const finished = [];

  for (const book of all_books) {
    const start_end = book.startEnd;

    const end_date = start_end?.end || null;
    if (!end_date) continue;

    const end_year = new Date(end_date).getFullYear();
    if (end_year !== target_year) continue;

    finished.push(book);
  }

  const sort = options.sort || 'end_desc';

  finished.sort((a, b) => {
    if (sort === 'end_asc') {
      const date_a = a.startEnd?.end || a.startEnd?.start || '';
      const date_b = b.startEnd?.end || b.startEnd?.start || '';
      return new Date(date_a) - new Date(date_b);
    }
    if (sort === 'title_asc') {
      return (a.title || '').localeCompare(b.title || '');
    }
    if (sort === 'title_desc') {
      return (b.title || '').localeCompare(a.title || '');
    }
    if (sort === 'pages_desc') {
      const pa = a.pages?.totalPages || 0;
      const pb = b.pages?.totalPages || 0;
      return pb - pa;
    }
    const date_a = a.startEnd?.end || a.startEnd?.start || '';
    const date_b = b.startEnd?.end || b.startEnd?.start || '';
    return new Date(date_b) - new Date(date_a);
  });

  if (include_all) {
    const response = {
      year: target_year,
      results: finished,
      total_count: finished.length,
      has_more: false,
      next_cursor: null,
    };
    if (with_stats) {
      response.stats = aggregate_book_stats(finished);
    }
    return response;
  }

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

  const response = {
    year: target_year,
    results,
    has_more,
    next_cursor,
    total_count: finished.length,
  };

  if (with_stats) {
    // Estatísticas do ano completo, independente da página pedida
    response.stats = aggregate_book_stats(finished);
  }

  return response;
}
