// Mapper: converte página do Notion para objeto de entretenimento simplificado
export function map_page_to_entertainment(page) {
  const props = page.properties || {};

  // Helpers de extração: normalizam cada tipo de propriedade Notion
  const get_title = (prop) => prop?.title?.map((t) => t.plain_text).join('') || '';
  const get_select = (prop) => prop?.select?.name || null;
  const get_status = (prop) => prop?.status?.name || null;
  const get_multi_select = (prop) => prop?.multi_select?.map((m) => m.name) || [];
  const get_rich_text = (prop) => prop?.rich_text?.map((t) => t.plain_text).join('') || '';
  const get_date = (prop) => prop?.date || null;
  const get_number = (prop) => prop?.number ?? null;
  const get_formula_string = (prop) => prop?.formula?.string ?? null;
  const get_files = (prop) => {
    if (!prop?.files || !prop.files.length) return null;
    const file = prop.files[0];
    return file?.external?.url || file?.file?.url || null;
  };

  // Mapeia cada propriedade do Notion para o modelo de dados do domínio
  const entertainment = {
    id: page.id,
    name: get_title(props.Name) || 'Sem título',
    status: get_status(props.Status),
    // Progress é formula no Notion ( Episodes seen / Episodes ), só leitura
    progress: get_formula_string(props.Progress),
    obs: get_rich_text(props.Obs),
    plot: get_rich_text(props.Plot),
    rating: get_select(props.Rating),
    type: get_select(props.Type),
    date: get_date(props.Date),
    nacionalidade: get_select(props.Nacionalidade),
    studios: get_multi_select(props['Studios/Streaming']),
    tags: get_multi_select(props['Genres/Tags']),
    episodesSeen: get_number(props['Episodes seen']),
    episodes: get_number(props.Episodes),
    coverUrl: get_files(props.Cover),
    createdTime: page.created_time,
    lastEditedTime: page.last_edited_time,
  };

  // Remove campos vazios do objeto final, exceto "id"
  Object.keys(entertainment).forEach((key) => {
    const value = entertainment[key];
    const is_empty =
      value === null ||
      value === undefined ||
      (Array.isArray(value) && value.length === 0) ||
      (typeof value === 'string' && value === '');
    if (is_empty && key !== 'id') delete entertainment[key];
  });

  return entertainment;
}

// Mapper: converte dados do app para formato de propriedades da API Notion
export function map_entertainment_to_notion_properties(data) {
  const properties = {};

  if (data.name !== undefined) {
    properties.Name = { title: [{ text: { content: data.name } }] };
  }

  if (data.status !== undefined) {
    properties.Status = { status: { name: data.status } };
  }

  // progress não aparece aqui: é formula no Notion (derivada de episodesSeen/episodes),
  // somente leitura — escrever seria no-op silencioso (o Notion aceita e ignora).

  // rich_text limpa a propriedade com lista vazia; null em content quebraria a validação do Notion
  if (data.obs !== undefined) {
    properties.Obs = { rich_text: data.obs ? [{ text: { content: data.obs } }] : [] };
  }

  if (data.plot !== undefined) {
    properties.Plot = { rich_text: data.plot ? [{ text: { content: data.plot } }] : [] };
  }

  if (data.rating !== undefined) {
    properties.Rating = { select: { name: String(data.rating) } };
  }

  if (data.type !== undefined) {
    properties.Type = { select: { name: String(data.type) } };
  }

  if (data.date !== undefined) {
    const date_obj = data.date;
    if (typeof date_obj === 'string') {
      properties.Date = { date: { start: date_obj } };
    } else if (date_obj && (date_obj.start || date_obj.end)) {
      properties.Date = {
        date: {
          start: date_obj.start || null,
          end: date_obj.end || null,
        },
      };
    }
  }

  if (data.nacionalidade !== undefined) {
    properties.Nacionalidade = { select: { name: data.nacionalidade } };
  }

  if (data.studios !== undefined) {
    properties['Studios/Streaming'] = {
      multi_select: Array.isArray(data.studios)
        ? data.studios.map((s) => ({ name: s }))
        : [{ name: data.studios }],
    };
  }

  if (data.tags !== undefined) {
    properties['Genres/Tags'] = {
      multi_select: Array.isArray(data.tags)
        ? data.tags.map((t) => ({ name: t }))
        : [{ name: data.tags }],
    };
  }

  if (data.episodesSeen !== undefined) {
    properties['Episodes seen'] = { number: data.episodesSeen };
  }

  if (data.episodes !== undefined) {
    properties.Episodes = { number: data.episodes };
  }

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

  return properties;
}
