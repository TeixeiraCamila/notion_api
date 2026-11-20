// Exporta esquema + todas as linhas ativas de um domínio Notion para um único JSON.
// Detecta sozinho se a env aponta para um database direto (books, entertainment)
// ou para uma página com child databases (finances).
// Uso: node scripts/notion_export.mjs <dominio> [caminho/saida.json]
//      node scripts/notion_export.mjs all
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import 'dotenv/config';
import { get_client } from '../lib/client.js';
import { with_rate_limit } from '../lib/rateLimiter.js';
import { descobrir_databases } from '../lib/domains/finances/discovery.js';

// Domínios que têm env NOTION_<DOM>_API_KEY/_DATABASE_ID configurada
function dominios_disponiveis() {
  return Object.keys(process.env)
    .filter((k) => k.endsWith('_API_KEY') && k.startsWith('NOTION_'))
    .map((k) =>
      k
        .replace(/^NOTION_/, '')
        .replace(/_API_KEY$/, '')
        .toLowerCase()
    )
    .filter(
      (dominio) =>
        process.env[`NOTION_${dominio.toUpperCase()}_API_KEY`] &&
        process.env[`NOTION_${dominio.toUpperCase()}_DATABASE_ID`]
    );
}

// Título da página = primeira propriedade type title preenchida
function extrair_titulo(properties) {
  for (const valor of Object.values(properties)) {
    if (valor?.type === 'title') {
      return valor.title.map((t) => t.plain_text).join('');
    }
  }
  return '';
}

// Busca todas as linhas do database paginando até o fim
async function buscar_linhas(chamada, client, database_id) {
  const linhas = [];
  let cursor;
  do {
    const resposta = await chamada(() =>
      client.databases.query({ database_id, page_size: 100, start_cursor: cursor })
    );
    for (const page of resposta.results) {
      linhas.push({
        id: page.id,
        criado_em: page.created_time,
        atualizado_em: page.last_edited_time,
        titulo: extrair_titulo(page.properties),
        properties: page.properties,
      });
    }
    cursor = resposta.has_more ? resposta.next_cursor : undefined;
  } while (cursor);
  return linhas;
}

/**
 * Resolve a raiz em um mapa { nome: { id, esquema } }.
 * Tenta databases.retrieve primeiro; se a raiz não for um database
 * (é uma página), cai para a descoberta de child databases.
 */
async function resolver_databases(chamada, client, raiz) {
  try {
    const db = await chamada(() => client.databases.retrieve({ database_id: raiz }));
    const nome = db.title?.map((t) => t.plain_text).join('') || 'Database';
    return { [nome]: { id: raiz, esquema: db.properties ?? {} } };
  } catch (erro) {
    // Só cai para discovery se o id não for um database; 401/429/5xx são erro de verdade
    const eh_id_invalido =
      erro.status === 400 ||
      erro.status === 404 ||
      erro.code === 'object_not_found' ||
      erro.code === 'validation_error';
    if (!eh_id_invalido) throw erro;

    console.log(`🔍 Raiz não é database — procurando child databases...`);
    const mapa = await descobrir_databases(client, raiz);
    const databases = {};
    for (const [nome, id] of Object.entries(mapa)) {
      const db = await chamada(() => client.databases.retrieve({ database_id: id }));
      databases[nome] = { id, esquema: db.properties ?? {} };
    }
    return databases;
  }
}

async function exportar_dominio(dominio, saida) {
  const domain = get_client(dominio);
  if (!domain) {
    throw new Error(
      `Domínio "${dominio}" sem NOTION_${dominio.toUpperCase()}_API_KEY/_DATABASE_ID no .env`
    );
  }

  // Rate limiter por domínio de integração, igual ao runtime do servidor
  const chamada = (fn) => with_rate_limit(dominio, fn);

  console.log(`🔍 Resolvendo databases de "${dominio}"...`);
  const databases = await resolver_databases(chamada, domain.client, domain.databaseId);
  console.log(`   Encontradas: ${Object.keys(databases).join(', ') || 'nenhuma'}`);

  const dump = {
    exportado_em: new Date().toISOString(),
    dominio,
    raiz: domain.databaseId,
    databases: {},
    // Índice id → { database, titulo } para resolver relations UUID sem cruzar os arrays
    indice_paginas: {},
  };

  for (const [nome, { id, esquema }] of Object.entries(databases)) {
    const linhas = await buscar_linhas(chamada, domain.client, id);

    for (const linha of linhas) {
      dump.indice_paginas[linha.id] = { database: nome, titulo: linha.titulo };
    }

    dump.databases[nome] = { id, esquema, total: linhas.length, linhas };
    console.log(`📦 ${nome}: ${linhas.length} linhas`);
  }

  await mkdir(path.dirname(saida), { recursive: true });
  await writeFile(saida, JSON.stringify(dump, null, 2), 'utf8');
  console.log(`🏁 Export salvo em ${saida}`);
}

async function main() {
  const [arg_dominio, arg_saida] = process.argv.slice(2);

  if (!arg_dominio) {
    console.log('Uso: node scripts/notion_export.mjs <dominio> [caminho/saida.json]');
    console.log('     npm run backup (exporta todos os domínios Notion configurados)');
    console.log(`Domínios disponíveis: ${dominios_disponiveis().join(', ') || 'nenhum'}`);
    process.exitCode = 1;
    return;
  }

  const exportar_todos = arg_dominio.toLowerCase() === 'all';
  if (exportar_todos && arg_saida) {
    console.error('❌ Não informe um arquivo de saída ao exportar todos os domínios');
    process.exitCode = 1;
    return;
  }

  const dominios = exportar_todos
    ? dominios_disponiveis()
    : [arg_dominio.toLowerCase()];
  if (dominios.length === 0) {
    console.error('❌ Nenhum domínio Notion configurado para backup');
    process.exitCode = 1;
    return;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  let falhas = 0;

  for (const dominio of dominios) {
    const saida = path.resolve(
      arg_saida ??
        (exportar_todos
          ? `lib/domains/${dominio}/backup/notion_export_${timestamp}.json`
          : `lib/domains/${dominio}/backup/notion_export.json`)
    );

    try {
      await exportar_dominio(dominio, saida);
    } catch (erro) {
      falhas += 1;
      console.error(`❌ Backup de "${dominio}" falhou: ${erro.message}`);
    }
  }

  if (falhas > 0) {
    console.error(`❌ ${falhas} domínio(s) não foram exportados`);
    process.exitCode = 1;
  }
}

main().catch((erro) => {
  console.error(`❌ Erro no backup: ${erro.message}`);
  process.exitCode = 1;
});
