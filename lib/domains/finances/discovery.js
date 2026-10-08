// Descobre os child databases da página raiz de finances (o env aponta para uma página, não um DB).
// Usado pelos scripts de setup/export e pelo service do domínio.
const PROFUNDIDADE_MAXIMA = 8;

/**
 * Varre a árvore de blocos da página procurando child databases.
 * @param {import('@notionhq/client').Client} client
 * @param {string} root_id - id da página raiz (NOTION_FINANCES_DATABASE_ID)
 * @returns {Promise<Record<string, string>>} mapa { título: database_id }
 */
export async function descobrir_databases(client, root_id) {
  async function walk(block_id, profundidade) {
    if (profundidade > PROFUNDIDADE_MAXIMA) return {};
    const encontradas = {};
    let cursor;
    do {
      const page = await client.blocks.children.list({
        block_id,
        page_size: 100,
        start_cursor: cursor,
      });
      for (const bloco of page.results) {
        if (bloco.type === 'child_database') {
          const titulo = bloco.child_database?.title ?? '';
          if (titulo) encontradas[titulo] = bloco.id;
          // Não desce para dentro do database (seriam as linhas)
          continue;
        }
        if (bloco.has_children) {
          Object.assign(encontradas, await walk(bloco.id, profundidade + 1));
        }
      }
      cursor = page.has_more ? page.next_cursor : undefined;
    } while (cursor);
    return encontradas;
  }

  return walk(root_id, 0);
}
