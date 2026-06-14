// Dependências: service de livros e schemas Zod para validação de entrada
import * as bookService from "./service.js";
import {
  createBookSchema,
  updateBookSchema,
  createContentSchema,
  bookIdParamSchema,
  listBooksQuerySchema,
  contentQuerySchema,
  formatZodError,
} from "./schema.js";

// Controller: lista livros com paginação, busca textual e filtro por status
export async function listBooks(req, res) {
  // Valida query params (pageSize, startCursor, search, status) com Zod
  const validation = listBooksQuerySchema.safeParse(req.query);
  if (!validation.success) {
    return res.status(400).json(formatZodError(validation.error));
  }

  const { pageSize, startCursor, search, status, wasReadIn } = validation.data;

  try {
    const result = await bookService.listBooks({
      pageSize,
      startCursor,
      search,
      status,
      wasReadIn,
    });
    res.json(result);
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erro ao listar livros", message: error.message });
  }
}

// Controller: busca todos os livros sem paginação (uso interno/estatísticas)
export async function fetchAllBooks(req, res) {
  try {
    const books = await bookService.fetchAllBooks();
    res.json({ data: books, total: books.length });
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erro ao buscar livros", message: error.message });
  }
}

// Controller: busca livro específico por ID do Notion, com tratamento de 404
export async function getBook(req, res) {
  // Valida parâmetro de rota com schema Zod
  const validation = bookIdParamSchema.safeParse(req.params);
  if (!validation.success) {
    return res.status(400).json(formatZodError(validation.error));
  }

  const { id } = validation.data;

  try {
    const book = await bookService.fetchBookById(id);
    res.json(book);
  } catch (error) {
    if (error.code === "object_not_found" || error.status === 404) {
      return res
        .status(404)
        .json({ error: "Livro não encontrado", message: error.message });
    }
    res
      .status(500)
      .json({ error: "Erro ao buscar livro", message: error.message });
  }
}

// Controller: cria novo livro no banco Notion — valida body com createBookSchema
export async function createBook(req, res) {
  const validation = createBookSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json(formatZodError(validation.error));
  }

  try {
    const book = await bookService.createBook(validation.data);
    res.status(201).json(book);
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erro ao criar livro", message: error.message });
  }
}

// Controller: atualiza livro existente por ID (PATCH parcial)
export async function updateBook(req, res) {
  // Validação dupla: parâmetro da rota + corpo da requisição
  const paramValidation = bookIdParamSchema.safeParse(req.params);
  if (!paramValidation.success) {
    return res.status(400).json(formatZodError(paramValidation.error));
  }

  const bodyValidation = updateBookSchema.safeParse(req.body);
  if (!bodyValidation.success) {
    return res.status(400).json(formatZodError(bodyValidation.error));
  }

  const { id } = paramValidation.data;

  try {
    const book = await bookService.updateBook(id, bodyValidation.data);
    res.json(book);
  } catch (error) {
    if (error.code === "object_not_found" || error.status === 404) {
      return res
        .status(404)
        .json({ error: "Livro não encontrado", message: error.message });
    }
    res
      .status(500)
      .json({ error: "Erro ao atualizar livro", message: error.message });
  }
}

// Controller: deleta livro (arquiva no Notion) por ID — soft delete
export async function deleteBook(req, res) {
  const validation = bookIdParamSchema.safeParse(req.params);
  if (!validation.success) {
    return res.status(400).json(formatZodError(validation.error));
  }

  const { id } = validation.data;

  try {
    const result = await bookService.deleteBook(id);
    res.json(result);
  } catch (error) {
    if (error.code === "object_not_found" || error.status === 404) {
      return res
        .status(404)
        .json({ error: "Livro não encontrado", message: error.message });
    }
    res
      .status(500)
      .json({ error: "Erro ao deletar livro", message: error.message });
  }
}

// Controller: adiciona blocos de conteúdo ao final de uma página existente
export async function appendPageContent(req, res) {
  const paramValidation = bookIdParamSchema.safeParse(req.params);
  if (!paramValidation.success) {
    return res.status(400).json(formatZodError(paramValidation.error));
  }

  const bodyValidation = createContentSchema.safeParse(req.body);
  if (!bodyValidation.success) {
    return res.status(400).json(formatZodError(bodyValidation.error));
  }

  const { id } = paramValidation.data;
  const { blocks, content } = bodyValidation.data;

  // Fallback: converte content string para blocks se blocks não foi fornecido
  let blocksToAdd = blocks;
  if (!blocks && content) {
    blocksToAdd = parseContentToBlocks(content);
  }

  if (!blocksToAdd || blocksToAdd.length === 0) {
    return res.status(400).json({ error: "Nenhum bloco válido fornecido" });
  }

  try {
    const result = await bookService.appendPageContent(id, blocksToAdd);
    res.status(201).json(result);
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erro ao adicionar conteúdo", message: error.message });
  }
}

// Controller: substitui conteúdo completo de uma página (remove existente + adiciona novo)
export async function updatePageContent(req, res) {
  const paramValidation = bookIdParamSchema.safeParse(req.params);
  if (!paramValidation.success) {
    return res.status(400).json(formatZodError(paramValidation.error));
  }

  const bodyValidation = createContentSchema.safeParse(req.body);
  if (!bodyValidation.success) {
    return res.status(400).json(formatZodError(bodyValidation.error));
  }

  const { id } = paramValidation.data;
  const { blocks, content } = bodyValidation.data;

  // Converte content string para blocks, ou usa array vazio se nada for fornecido
  let blocksToSet = blocks;
  if (!blocks && content) {
    blocksToSet = parseContentToBlocks(content);
  } else if (!blocks && !content) {
    blocksToSet = [];
  }

  try {
    const result = await bookService.updatePageContent(id, blocksToSet);
    res.json(result);
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erro ao substituir conteúdo", message: error.message });
  }
}

// Controller: retorna opções de select/multi_select/status do banco Notion
export async function getOptions(req, res) {
  try {
    const options = await bookService.getOptions();
    res.json(options);
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erro ao obter opções", message: error.message });
  }
}

// Controller: calcula e retorna estatísticas agregadas de todos os livros
export async function getBookStats(req, res) {
  try {
    const stats = await bookService.getBookStats();
    res.json(stats);
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erro ao obter estatísticas", message: error.message });
  }
}

// Função auxiliar: converte string ou objeto simples em bloco Notion (paragraph)
function parseContentToBlocks(content) {
  if (typeof content === "string") {
    return [
      {
        object: "block",
        type: "paragraph",
        paragraph: { rich_text: [{ type: "text", text: { content } }] },
      },
    ];
  }

  if (content.text || content.content) {
    const text = content.text || content.content;
    return [
      {
        object: "block",
        type: "paragraph",
        paragraph: {
          rich_text: [{ type: "text", text: { content: String(text) } }],
        },
      },
    ];
  }

  return [];
}
