// Mapper: converte página do Notion para objeto de entretenimento simplificado
export function mapPageToEntertainment(page) {
  const props = page.properties || {};

  // Helpers de extração: normalizam cada tipo de propriedade Notion
  const getTitle = (prop) =>
    prop?.title?.map((t) => t.plain_text).join("") || "";
  const getSelect = (prop) => prop?.select?.name || null;
  const getStatus = (prop) => prop?.status?.name || null;
  const getMultiSelect = (prop) => prop?.multi_select?.map((m) => m.name) || [];
  const getRichText = (prop) =>
    prop?.rich_text?.map((t) => t.plain_text).join("") || "";
  const getDate = (prop) => prop?.date || null;
  const getNumber = (prop) => prop?.number ?? null;
  const getFiles = (prop) => {
    if (!prop?.files || !prop.files.length) return null;
    const file = prop.files[0];
    return file?.external?.url || file?.file?.url || null;
  };

  // Mapeia cada propriedade do Notion para o modelo de dados do domínio
  const entertainment = {
    id: page.id,
    name: getTitle(props.Name) || "Sem título",
    status: getStatus(props.Status),
    progress: getRichText(props.Progress),
    rating: getSelect(props.Rating),
    type: getSelect(props.Type),
    date: getDate(props.Date),
    nacionalidade: getSelect(props.Nacionalidade),
    studios: getMultiSelect(props["Studios/Streaming"]),
    tags: getMultiSelect(props["Genres/Tags"]),
    episodesSeen: getNumber(props["Episodes seen"]),
    episodes: getNumber(props.Episodes),
    coverUrl: getFiles(props.Cover),
    createdTime: page.created_time,
    lastEditedTime: page.last_edited_time,
    quest: getMultiSelect(props["Quest"]),
  };

  // Remove campos vazios do objeto final, exceto "id"
  Object.keys(entertainment).forEach((key) => {
    const value = entertainment[key];
    const isEmpty =
      value === null ||
      value === undefined ||
      (Array.isArray(value) && value.length === 0) ||
      (typeof value === "string" && value === "");
    if (isEmpty && key !== "id") delete entertainment[key];
  });

  return entertainment;
}

// Mapper: converte dados do app para formato de propriedades da API Notion
export function mapEntertainmentToNotionProperties(data) {
  const properties = {};

  if (data.name !== undefined) {
    properties.Name = { title: [{ text: { content: data.name } }] };
  }

  if (data.status !== undefined) {
    properties.Status = { status: { name: data.status } };
  }

  if (data.progress !== undefined) {
    properties.Progress = { rich_text: [{ text: { content: data.progress } }] };
  }

  if (data.rating !== undefined) {
    properties.Rating = { select: { name: String(data.rating) } };
  }

  if (data.type !== undefined) {
    properties.Type = { select: { name: String(data.type) } };
  }

  if (data.date !== undefined) {
    const dateObj = data.date;
    if (typeof dateObj === "string") {
      properties.Date = { date: { start: dateObj } };
    } else if (dateObj && (dateObj.start || dateObj.end)) {
      properties.Date = {
        date: {
          start: dateObj.start || null,
          end: dateObj.end || null,
        },
      };
    }
  }

  if (data.nacionalidade !== undefined) {
    properties.Nacionalidade = { select: { name: data.nacionalidade } };
  }

  if (data.studios !== undefined) {
    properties["Studios/Streaming"] = {
      multi_select: Array.isArray(data.studios)
        ? data.studios.map((s) => ({ name: s }))
        : [{ name: data.studios }],
    };
  }

  if (data.tags !== undefined) {
    properties["Genres/Tags"] = {
      multi_select: Array.isArray(data.tags)
        ? data.tags.map((t) => ({ name: t }))
        : [{ name: data.tags }],
    };
  }

  if (data.episodesSeen !== undefined) {
    properties["Episodes seen"] = { number: data.episodesSeen };
  }

  if (data.episodes !== undefined) {
    properties.Episodes = { number: data.episodes };
  }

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

  if (data.quest !== undefined) {
    properties["Quest"] = {
      multi_select: Array.isArray(data.quest)
        ? data.quest.map((t) => ({ name: t }))
        : [{ name: data.quest }],
    };
  }

  return properties;
}
