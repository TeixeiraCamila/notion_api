// Utilitário: clona objeto com proteção contra referências circulares (WeakSet)
function safe_clone(obj) {
  const seen = new WeakSet();
  return JSON.parse(
    JSON.stringify(obj, (key, value) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return undefined;
        seen.add(value);
      }
      return value;
    })
  );
}

// Mapper: converte página do Notion (formato API) para objeto de livro simplificado
export function map_page_to_book(page) {
  const p = page.properties;

  // Mapeia cada propriedade do Notion (ex: "Name.title[0].plain_text") para campo do livro
  const book = {
    id: page.id,
    title: p.Name?.title?.[0]?.plain_text || 'Sem título',
    author: p.Author?.multi_select?.map((i) => i.name) || [],
    pages: {
      totalPages: p['Total Pages']?.number || null,
      currentlyPage: p['Currently Page']?.number || null,
    },
    status: p.Status?.select?.name || null,
    wasReadIn: p['Was read in']?.multi_select?.map((i) => i.name) || [],
    startEnd: p['Start and End']?.date || null,
    cover: p.Cover?.files?.map((f) => f.file?.url || f.external?.url) || [],
    type: p.Type?.multi_select?.map((i) => i.name) || [],
    literaryAtlas: p.Atlas?.select?.name || null,
    rate: p.Rate?.select?.name || null,
    iHaveCopy: p['I have a copy of this']?.checkbox || false,
    firstPublished: p['First published in']?.select?.name || null,
    genres: p.Genres?.multi_select?.map((i) => i.name) || [],
    publishedBy: p['Published by']?.select?.name || null,
    progress: p.Progress?.formula?.string || null,
    seriesInfo: {
      bookSeries: p['Book Series Name']?.select?.name || null,
      volume: p.Volume?.number || null,
    },
  };

  // Limpeza: remove campos vazios (null, undefined, array vazio) exceto "id"
  Object.keys(book).forEach((key) => {
    const value = book[key];
    const is_empty =
      value === null || value === undefined || (Array.isArray(value) && value.length === 0);
    if (is_empty && key !== 'id') delete book[key];
  });

  return safe_clone(book);
}

// Mapper: converte dados do livro para formato de propriedades da API Notion
export function map_book_to_notion_properties(data) {
  const properties = {};

  if (data.title !== undefined) {
    properties.Name = { title: [{ text: { content: data.title } }] };
  }

  if (data.author !== undefined) {
    properties.Author = {
      multi_select: Array.isArray(data.author)
        ? data.author.map((a) => ({ name: a }))
        : [{ name: data.author }],
    };
  }

  const pages = data.pages || {};

  if (pages.totalPages !== undefined) {
    properties['Total Pages'] = { number: pages.totalPages };
  }

  if (pages.currentlyPage !== undefined) {
    properties['Currently Page'] = { number: pages.currentlyPage };
  }

  if (data.status !== undefined) {
    properties.Status = { select: { name: data.status } };
  }

  if (data.wasReadIn !== undefined) {
    properties['Was read in'] = {
      multi_select: Array.isArray(data.wasReadIn)
        ? data.wasReadIn.map((w) => ({ name: w }))
        : [{ name: data.wasReadIn }],
    };
  }

  // null limpa a data no Notion; undefined preserva o valor atual (PATCH parcial)
  if (data.startEnd === null) {
    properties['Start and End'] = { date: null };
  } else if (data.startEnd !== undefined) {
    // Suporta date como string (apenas início) ou objeto { start, end }
    if (typeof data.startEnd === 'string') {
      properties['Start and End'] = { date: { start: data.startEnd } };
    } else if (data.startEnd && data.startEnd.start) {
      properties['Start and End'] = { date: data.startEnd };
    }
  }

  // Cover URL: valida se não está vazia antes de montar o objeto external
  if (data.coverUrl !== undefined && data.coverUrl !== null && data.coverUrl.trim() !== '') {
    const trimmed_url = data.coverUrl.trim();
    properties.Cover = {
      files: [
        {
          name: 'cover',
          type: 'external',
          external: { url: trimmed_url },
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
    properties['I have a copy of this'] = { checkbox: data.iHaveCopy };
  }

  if (data.firstPublished !== undefined) {
    properties['First published in'] = {
      select: { name: data.firstPublished },
    };
  }

  if (data.genres !== undefined) {
    properties.Genres = {
      multi_select: Array.isArray(data.genres)
        ? data.genres.map((g) => ({ name: g }))
        : [{ name: data.genres }],
    };
  }

  if (data.publishedBy !== undefined) {
    properties['Published by'] = { select: { name: data.publishedBy } };
  }

  // Série e volume moram aninhados em seriesInfo (mesmo formato devolvido na leitura)
  const series = data.seriesInfo || {};

  if (series.bookSeries !== undefined) {
    // O Notion recusa nome de select vazio e só limpa a propriedade com null;
    // sem esta tradução, apagar a série numa edição tomaria 400 em inglês
    const nome = series.bookSeries;
    properties['Book Series Name'] =
      nome === null || nome === '' ? { select: null } : { select: { name: nome } };
  }

  if (series.volume !== undefined) {
    properties.Volume = { number: series.volume };
  }

  return properties;
}
