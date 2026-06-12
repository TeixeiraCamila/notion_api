// Utilitário: clona objeto com proteção contra referências circulares (WeakSet)
function safeClone(obj) {
  const seen = new WeakSet();
  return JSON.parse(
    JSON.stringify(obj, (key, value) => {
      if (typeof value === "object" && value !== null) {
        if (seen.has(value)) return undefined;
        seen.add(value);
      }
      return value;
    }),
  );
}

// Mapper: converte página do Notion (formato API) para objeto de livro simplificado
export function mapPageToBook(page) {
  const p = page.properties;

  // Mapeia cada propriedade do Notion (ex: "Name.title[0].plain_text") para campo do livro
  const book = {
    id: page.id,
    name: p.Name?.title?.[0]?.plain_text || "Sem título",
    author: p.Author?.multi_select?.map((i) => i.name) || [],
    totalPages: p["Total Pages"]?.number || null,
    currentlyOn: p["Currently on"]?.number || null,
    status: p.Status?.select?.name || null,
    wasReadIn: p["Was read in"]?.multi_select?.map((i) => i.name) || [],
    startEnd: p["Start and End"]?.date || null,
    cover: p.Cover?.files?.map((f) => f.file?.url || f.external?.url) || [],
    type: p.Type?.multi_select?.map((i) => i.name) || [],
    literaryAtlas: p.Atlas?.select?.name || null,
    rate: p.Rate?.select?.name || null,
    iHaveCopy: p["I have a copy of this"]?.checkbox || false,
    firstPublished: p["First published in"]?.select?.name || null,
    genres: p.Tags?.multi_select?.map((i) => i.name) || [],
    publishedBy: p["Published by"]?.multi_select?.map((i) => i.name) || [],
    progress: p.Progress?.formula?.string || null,
    bookSeries: p["Book Series Name"]?.select?.name || null,
    quest: p.Quest?.multi_select?.map((i) => i.name) || [],
  };

  // Limpeza: remove campos vazios (null, undefined, array vazio) exceto "id"
  Object.keys(book).forEach((key) => {
    const value = book[key];
    const isEmpty =
      value === null ||
      value === undefined ||
      (Array.isArray(value) && value.length === 0);
    if (isEmpty && key !== "id") delete book[key];
  });

  return safeClone(book);
}

// Mapper: converte dados do livro para formato de propriedades da API Notion
export function mapBookToNotionProperties(data, isUpdate = false) {
  const properties = {};

  if (data.name !== undefined) {
    properties.Name = { title: [{ text: { content: data.name } }] };
  }

  if (data.author !== undefined) {
    properties.Author = {
      multi_select: Array.isArray(data.author)
        ? data.author.map((a) => ({ name: a }))
        : [{ name: data.author }],
    };
  }

  if (data.totalPages !== undefined) {
    properties["Total Pages"] = { number: data.totalPages };
  }

  if (data.currentlyOn !== undefined) {
    properties["Currently on"] = { number: data.currentlyOn };
  }

  if (data.status !== undefined) {
    properties.Status = { select: { name: data.status } };
  }

  if (data.wasReadIn !== undefined) {
    properties["Was read in"] = {
      multi_select: Array.isArray(data.wasReadIn)
        ? data.wasReadIn.map((w) => ({ name: w }))
        : [{ name: data.wasReadIn }],
    };
  }

  // Suporta date como string (apenas início) ou objeto { start, end }
  if (data.startEnd !== undefined) {
    if (typeof data.startEnd === "string") {
      properties["Start and End"] = { date: { start: data.startEnd } };
    } else if (data.startEnd && data.startEnd.start) {
      properties["Start and End"] = { date: data.startEnd };
    }
  }

  // Cover URL: valida se não está vazia antes de montar o objeto external
  if (
    data.coverUrl !== undefined &&
    data.coverUrl !== null &&
    data.coverUrl.trim() !== ""
  ) {
    const trimmedUrl = data.coverUrl.trim();
    properties.Cover = {
      files: [
        {
          name: "cover",
          type: "external",
          external: { url: trimmedUrl },
        },
      ],
    };
  }

  if (data.type !== undefined) {
    const types = Array.isArray(data.type) ? data.type : [data.type];
    properties.Type = { multi_select: types.map((t) => ({ name: t })) };
  }

  if (data.literaryAtlas !== undefined) {
    properties.Atlas = { select: { name: data.literaryAtlas } };
  }

  if (data.rate !== undefined) {
    properties.Rate = { select: { name: data.rate } };
  }

  if (data.iHaveCopy !== undefined) {
    properties["I have a copy of this"] = { checkbox: data.iHaveCopy };
  }

  if (data.firstPublished !== undefined) {
    properties["First published in"] = {
      select: { name: data.firstPublished },
    };
  }

  if (data.genres !== undefined) {
    properties.Tags = {
      multi_select: Array.isArray(data.genres)
        ? data.genres.map((g) => ({ name: g }))
        : [{ name: data.genres }],
    };
  }

  if (data.publishedBy !== undefined) {
    properties["Published by"] = {
      multi_select: Array.isArray(data.publishedBy)
        ? data.publishedBy.map((p) => ({ name: p }))
        : [{ name: data.publishedBy }],
    };
  }

  if (data.bookSeries !== undefined) {
    properties["Book Series Name"] = { select: { name: data.bookSeries } };
  }

  if (data.quest !== undefined) {
    properties.Quest = {
      multi_select: Array.isArray(data.quest)
        ? data.quest.map((a) => ({ name: a }))
        : [{ name: data.quest }],
    };
  }

  return properties;
}
