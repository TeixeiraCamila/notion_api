import { getClient, getCache, clearCache } from "../../client.js";
import { mapPageToBook, mapBookToNotionProperties } from "./mappers.js";

function buildCacheKey(prefix, options) {
  return Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}_${v}`)
    .join("_");
}

let lastSearchParams = {};

function invalidateCacheIfParamsChanged(options) {
  const { search = "", status = "all" } = options;
  if (
    lastSearchParams.search !== search ||
    lastSearchParams.status !== status
  ) {
    lastSearchParams = { search, status };
    clearCache();
    console.log("🧹 Cache limpo: parâmetros de busca alterados");
  }
}

export async function listBooks(options = {}) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  invalidateCacheIfParamsChanged(options);
  const cacheKey = `listBooks_${buildCacheKey("list", options)}`;
  const cachedResponse = getCache().get(cacheKey);

  if (cachedResponse) {
    console.log("⚡ Servindo listBooks via CACHE");
    return cachedResponse;
  }

  const {
    pageSize = 20,
    startCursor = undefined,
    search = "",
    status = "all",
  } = options;

  try {
    const filters = [];

    if (status && status !== "all") {
      filters.push({ property: "Status", select: { equals: status } });
    }

    if (search && search.trim()) {
      filters.push({ property: "Name", title: { contains: search.trim() } });
    }

    const queryOptions = {
      database_id: domain.databaseId,
      page_size: Math.min(Number(pageSize), 100),
      sorts: [{ property: "Name", direction: "ascending" }],
    };

    if (startCursor) queryOptions.start_cursor = startCursor;
    if (filters.length > 0) {
      queryOptions.filter =
        filters.length === 1 ? filters[0] : { and: filters };
    }

    const response = await notion.databases.query(queryOptions);
    const books = response.results.map(mapPageToBook);

    const result = {
      data: books,
      pagination: {
        pageSize: queryOptions.page_size,
        hasMore: response.has_more,
        nextCursor: response.next_cursor || null,
      },
    };

    getCache().set(cacheKey, result);
    return result;
  } catch (error) {
    console.error("❌ Erro em listBooks():", error.message);
    throw new Error(error.message);
  }
}

export async function fetchBookById(pageId) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("🔍 Buscando livro por ID:", pageId);

  try {
    const page = await notion.pages.retrieve({ page_id: pageId });
    return mapPageToBook(page);
  } catch (error) {
    console.error("❌ Erro ao buscar livro por ID:", error.message);
    throw error;
  }
}

export async function fetchAllBooks() {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  const cacheKey = "fetchAllBooks";
  const cachedResponse = getCache().get(cacheKey);

  if (cachedResponse) {
    console.log("⚡ Servindo fetchAllBooks via CACHE");
    return cachedResponse;
  }

  try {
    const allBooks = [];
    let hasMore = true;
    let startCursor = undefined;

    while (hasMore) {
      const queryOptions = { database_id: domain.databaseId, page_size: 100 };
      if (startCursor) queryOptions.start_cursor = startCursor;

      const response = await notion.databases.query(queryOptions);

      response.results.forEach((page) => {
        const book = mapPageToBook(page);
        if (book.name !== "Sem título") allBooks.push(book);
      });

      hasMore = response.has_more;
      startCursor = response.next_cursor;
    }

    getCache().set(cacheKey, allBooks);
    return allBooks;
  } catch (error) {
    console.error("❌ Erro ao buscar todos os livros:", error.message);
    throw new Error(error.message);
  }
}

export async function createBook(data) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("📝 Criando livro:", data.name);

  try {
    const properties = mapBookToNotionProperties(data);
    if (Object.keys(properties).length === 0) {
      properties.Name = { title: [{ text: { content: data.name } }] };
    }

    const result = await notion.pages.create({
      parent: { database_id: domain.databaseId },
      properties,
    });

    console.log("✅ Livro criado com ID:", result.id);
    clearCache();
    return mapPageToBook(result);
  } catch (error) {
    console.error("❌ Erro ao criar livro:", error.message);
    throw new Error(error.message);
  }
}

export async function updateBook(pageId, data) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("✏️ Atualizando livro ID:", pageId);

  try {
    const properties = mapBookToNotionProperties(data, true);
    if (Object.keys(properties).length === 0) {
      throw new Error("Nenhuma propriedade válida para atualizar");
    }

    const result = await notion.pages.update({ page_id: pageId, properties });

    console.log("✅ Livro atualizado com sucesso");
    clearCache();
    return mapPageToBook(result);
  } catch (error) {
    console.error("❌ Erro ao atualizar livro:", error.message);
    throw new Error(error.message);
  }
}

export async function deleteBook(pageId) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("🗑️ Deletando livro ID:", pageId);

  try {
    await notion.pages.update({ page_id: pageId, archived: true });
    console.log("✅ Livro deletado (arquivado)");
    clearCache();
    return { success: true, id: pageId };
  } catch (error) {
    console.error("❌ Erro ao deletar livro:", error.message);
    throw new Error(error.message);
  }
}

export async function appendPageContent(pageId, blocks) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log(
    "➕ Adicionando conteúdo à página:",
    pageId,
    "- blocos:",
    blocks.length,
  );

  try {
    const response = await notion.blocks.children.append({
      block_id: pageId,
      children: blocks,
    });

    console.log("✅ Conteúdo adicionado com sucesso");
    return { blocks: response.results, hasChildren: response.has_children };
  } catch (error) {
    console.error("❌ Erro ao adicionar conteúdo:", error.message);
    throw new Error(error.message);
  }
}

export async function updatePageContent(pageId, blocks) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("🔄 Atualizando/substituindo conteúdo da página:", pageId);

  try {
    const existingBlocks = [];
    let hasMore = true;
    let startCursor = undefined;

    while (hasMore) {
      const queryOptions = { block_id: pageId, page_size: 100 };
      if (startCursor) queryOptions.start_cursor = startCursor;

      const response = await notion.blocks.children.list(queryOptions);
      existingBlocks.push(...response.results);
      hasMore = response.has_more;
      startCursor = response.next_cursor;
    }

    for (const block of existingBlocks) {
      await notion.blocks.delete({ block_id: block.id });
    }

    if (blocks.length === 0) {
      return { success: true, message: "Conteúdo existente removido" };
    }

    const response = await notion.blocks.children.append({
      block_id: pageId,
      children: blocks,
    });

    console.log("✅ Conteúdo atualizado com sucesso");
    return { blocks: response.results };
  } catch (error) {
    console.error("❌ Erro ao atualizar conteúdo:", error.message);
    throw new Error(error.message);
  }
}

export async function getOptions() {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  const cacheKey = "books:getOptions";
  const cachedResponse = getCache().get(cacheKey);

  if (cachedResponse) {
    console.log("⚡ Cache hit - getOptions");
    return cachedResponse;
  }

  try {
    const database = await notion.databases.retrieve({
      database_id: domain.databaseId,
    });
    const properties = database.properties || {};

    const options = {};

    for (const [key, prop] of Object.entries(properties)) {
      if (prop.type === "select" && prop.select?.options) {
        options[key] = prop.select.options.map((o) => o.name);
      } else if (prop.type === "multi_select" && prop.multi_select?.options) {
        options[key] = prop.multi_select.options.map((o) => o.name);
      } else if (prop.type === "status" && prop.status?.options) {
        options[key] = prop.status.options.map((o) => o.name);
      }
    }

    getCache().set(cacheKey, options);
    return options;
  } catch (error) {
    console.error("❌ Erro ao buscar options:", error.message);
    throw new Error(error.message);
  }
}

export async function getBookStats() {
  const allBooks = await fetchAllBooks();
  const totalBooks = allBooks.length;
  if (totalBooks === 0) return buildEmptyStats();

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
    //status
    if (book.status) {
      statusMap[book.status] = (statusMap[book.status] || 0) + 1;
    }

    // páginas
    if (book.status === "Read" && book.totalPages) {
      totalPages += book.totalPages;
      pagesCount++;
    }

    // rating
    if (book.status === "Read" && book.rate && book.rate !== "❤") {
      ratingDist[book.rate] = (ratingDist[book.rate] || 0) + 1;
      const numeric = extractNumericRating(book.rate);
      if (numeric !== null) {
        ratingSum += numeric;
        ratingCount++;
      }
    }

    // author
    if (book.status === "Read" && book.author?.length) {
      for (const a of book.author) {
        authorMap[a] = (authorMap[a] || 0) + 1;
      }
    }

    // genre
    if (book.status === "Read" && book.genres?.length) {
      for (const g of book.genres) {
        genreMap[g] = (genreMap[g] || 0) + 1;
      }
    }

    // year
    if (book.status === "Read" && book.wasReadIn?.length) {
      for (const y of book.wasReadIn) {
        const year = y.trim().slice(-4);
        if (/^\d{4}$/.test(year)) {
          yearMap[year] = (yearMap[year] || 0) + 1;
        }
      }
    }
    // Currently reading
    if (book.status === "Reading") {
      currentlyReading.push(book);
    }
  }

  return {
    totalBooks,
    currentlyReading,
    statusCounts: statusMap,
    totalPagesRead: totalPages,
    averagePagesRead: pagesCount > 0 ? Math.round(totalPages / pagesCount) : 0,
    averageRating:
      ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1) : "0.0",
    ratingDistribution: ratingDist,
    authorsMostRead: topEntries(authorMap, 10),
    genresDistribution: topEntries(genreMap, 10),
    statsByYear: sortYearDesc(yearMap),
    booksReadInYear: yearMap[currentYear] || 0,
    totalPagesReadInYear: computeYearPages(allBooks, currentYear),
  };
}

function extractNumericRating(rate) {
  const stars = (rate || "").match(/⭐/g);
  if (stars) return stars.length;
  const n = parseFloat(rate);
  return isNaN(n) ? null : n;
}
function topEntries(map, limit) {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, count]) => ({ [isNaN(key) ? "name" : "value"]: key, count }));
}

function sortYearDesc(yearMap) {
  return Object.entries(yearMap)
    .map(([year, count]) => ({ year: parseInt(year), count }))
    .sort((a, b) => b.year - a.year);
}
function computeYearPages(books, year) {
  return books
    .filter(
      (b) => b.status === "Read" && b.wasReadIn?.includes(year) && b.totalPages,
    )
    .reduce((sum, b) => sum + b.totalPages, 0);
}
function buildEmptyStats() {
  return {
    totalBooks: 0,
    currentlyReading: [],
    statusCounts: {},
    totalPagesRead: 0,
    averagePagesRead: 0,
    averageRating: "0.0",
    ratingDistribution: {},
    authorsMostRead: [],
    genresDistribution: [],
    statsByYear: [],
    booksReadInYear: 0,
    totalPagesReadInYear: 0,
  };
}
