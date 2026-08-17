import { getClient, getCache, clearCache, limitedClientCall } from "../../client.js";
import { mapPageToBook, mapBookToNotionProperties } from "./mappers.js";

// Função auxiliar: gera chave única de cache baseada nos parâmetros da consulta
function buildCacheKey(prefix, options) {
  return Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}_${v}`)
    .join("_");
}

let lastSearchParams = {};

// Invalida cache automaticamente quando parâmetros de busca (search/status) mudam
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
  // Verifica se parâmetros de busca mudaram para invalidar cache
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
    wasReadIn = ""
  } = options;

  try {
    // Constrói filtros dinamicamente: status e/ou search são opcionais
    const filters = [];

    if (status && status !== "all") {
      filters.push({ property: "Status", select: { equals: status } });
    }

    if (search && search.trim()) {
      filters.push({ property: "Name", title: { contains: search.trim() } });
    }

    if (wasReadIn) {
      filters.push({
        property: "Was read in",
        multi_select: { contains: wasReadIn },
      });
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

    // Passa a consulta pelo rate limiter para respeitar o limite de 3 req/s do Notion
    const response = await limitedClientCall("books", () =>
      notion.databases.query(queryOptions),
    );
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

// Service: busca página individual do Notion pelo ID e mapeia para objeto livro
export async function fetchBookById(pageId) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("🔍 Buscando livro por ID:", pageId);

  try {
    // Rate limit aplicado à busca individual por ID
    const page = await limitedClientCall("books", () =>
      notion.pages.retrieve({ page_id: pageId }),
    );
    return mapPageToBook(page);
  } catch (error) {
    console.error("❌ Erro ao buscar livro por ID:", error.message);
    throw error;
  }
}

// Service: busca todas as páginas paginando até o fim (resultado completo sem cache)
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

    // Paginação automática em lotes de 100 até esgotar todos os registros
    while (hasMore) {
      const queryOptions = { database_id: domain.databaseId, page_size: 100 };
      if (startCursor) queryOptions.start_cursor = startCursor;

      // Rate limit aplicado a cada página da paginação completa
      const response = await limitedClientCall("books", () =>
        notion.databases.query(queryOptions),
      );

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

// Service: cria página no Notion com propriedades mapeadas e invalida cache
export async function createBook(data) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("📝 Criando livro:", data.name);

  try {
    const properties = mapBookToNotionProperties(data);
    // Garante que ao menos o título seja enviado se nenhuma outra propriedade foi mapeada
    if (Object.keys(properties).length === 0) {
      properties.Name = { title: [{ text: { content: data.name } }] };
    }

    // Rate limit aplicado à criação da página
    const result = await limitedClientCall("books", () =>
      notion.pages.create({
        parent: { database_id: domain.databaseId },
        properties,
      }),
    );

    console.log("✅ Livro criado com ID:", result.id);
    clearCache();
    return mapPageToBook(result);
  } catch (error) {
    console.error("❌ Erro ao criar livro:", error.message);
    throw new Error(error.message);
  }
}

// Service: atualiza propriedades de uma página existente e invalida cache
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

    // Rate limit aplicado à atualização da página
    const result = await limitedClientCall("books", () =>
      notion.pages.update({ page_id: pageId, properties }),
    );

    console.log("✅ Livro atualizado com sucesso");
    clearCache();
    return mapPageToBook(result);
  } catch (error) {
    console.error("❌ Erro ao atualizar livro:", error.message);
    throw new Error(error.message);
  }
}

// Service: arquiva página (soft delete) no Notion — não há hard delete na API
export async function deleteBook(pageId) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("🗑️ Deletando livro ID:", pageId);

  try {
    // Notion não tem hard delete — usa arquivamento como deleção lógica
    // Rate limit aplicado ao arquivamento (soft delete)
    await limitedClientCall("books", () =>
      notion.pages.update({ page_id: pageId, archived: true }),
    );
    console.log("✅ Livro deletado (arquivado)");
    clearCache();
    return { success: true, id: pageId };
  } catch (error) {
    console.error("❌ Erro ao deletar livro:", error.message);
    throw new Error(error.message);
  }
}

// Service: anexa blocos de conteúdo ao final de uma página existente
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
    // Rate limit aplicado ao anexar blocos de conteúdo
    const response = await limitedClientCall("books", () =>
      notion.blocks.children.append({
        block_id: pageId,
        children: blocks,
      }),
    );

    console.log("✅ Conteúdo adicionado com sucesso");
    return { blocks: response.results, hasChildren: response.has_children };
  } catch (error) {
    console.error("❌ Erro ao adicionar conteúdo:", error.message);
    throw new Error(error.message);
  }
}

// Service: substitui conteúdo completo — deleta blocos existentes e insere novos
export async function updatePageContent(pageId, blocks) {
  const domain = getClient("books");
  if (!domain) throw new Error("Domínio books não configurado no .env");

  const { client: notion } = domain;
  console.log("🔄 Atualizando/substituindo conteúdo da página:", pageId);

  try {
    // Pagina todos os blocos existentes para removê-los antes de inserir os novos
    const existingBlocks = [];
    let hasMore = true;
    let startCursor = undefined;

    while (hasMore) {
      const queryOptions = { block_id: pageId, page_size: 100 };
      if (startCursor) queryOptions.start_cursor = startCursor;

      // Rate limit aplicado a cada página de blocos existentes
      const response = await limitedClientCall("books", () =>
        notion.blocks.children.list(queryOptions),
      );
      existingBlocks.push(...response.results);
      hasMore = response.has_more;
      startCursor = response.next_cursor;
    }

    for (const block of existingBlocks) {
      // Rate limit aplicado a cada bloco removido
      await limitedClientCall("books", () =>
        notion.blocks.delete({ block_id: block.id }),
      );
    }

    if (blocks.length === 0) {
      return { success: true, message: "Conteúdo existente removido" };
    }

    // Rate limit aplicado ao anexar blocos de conteúdo
    const response = await limitedClientCall("books", () =>
      notion.blocks.children.append({
        block_id: pageId,
        children: blocks,
      }),
    );

    console.log("✅ Conteúdo atualizado com sucesso");
    return { blocks: response.results };
  } catch (error) {
    console.error("❌ Erro ao atualizar conteúdo:", error.message);
    throw new Error(error.message);
  }
}

// Service: extrai opções de select/multi_select/status do schema do banco Notion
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
    // Consulta metadados do database Notion para obter definições das propriedades
    // Rate limit aplicado à consulta de metadados do database
    const database = await limitedClientCall("books", () =>
      notion.databases.retrieve({ database_id: domain.databaseId }),
    );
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

// Service: calcula estatísticas agregadas de todos os livros (páginas, ratings, autores, etc)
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

  // Itera todos os livros compilando: status, páginas, ratings, autores, gêneros, anos
  for (const book of allBooks) {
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

// Converte rating formatado (estrelas ⭐) ou numeral para valor numérico
function extractNumericRating(rate) {
  const stars = (rate || "").match(/⭐/g);
  if (stars) return stars.length;
  const n = parseFloat(rate);
  return isNaN(n) ? null : n;
}
// Retorna top N entradas de um mapa ordenado por frequência decrescente
function topEntries(map, limit) {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, count]) => ({ [isNaN(key) ? "name" : "value"]: key, count }));
}

// Ordena anos em ordem decrescente para o gráfico de estatísticas
function sortYearDesc(yearMap) {
  return Object.entries(yearMap)
    .map(([year, count]) => ({ year: parseInt(year), count }))
    .sort((a, b) => b.year - a.year);
}
// Soma total de páginas lidas em um ano específico
function computeYearPages(books, year) {
  return books
    .filter(
      (b) => b.status === "Read" && b.wasReadIn?.includes(year) && b.totalPages,
    )
    .reduce((sum, b) => sum + b.totalPages, 0);
}
// Retorna estrutura de estatísticas vazia quando não há livros cadastrados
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
