// Cria a base de demonstração de finances no Notion: contas Papi/Mami/Lola e
// duas compras parceladas no Papi. Idempotente: títulos existentes são pulados e
// os grupos de parcelas (relation Compra) são equilibrados a cada rodada.
// Uso: node scripts/finances_seed.mjs
import 'dotenv/config';
import { get_client } from '../lib/client.js';
import { with_rate_limit } from '../lib/rateLimiter.js';
import { descobrir_databases } from '../lib/domains/finances/discovery.js';

const domain = get_client('finances');
if (!domain) {
  console.log('❌ NOTION_FINANCES_API_KEY e NOTION_FINANCES_DATABASE_ID são obrigatórias no .env');
  process.exit(1);
}

const { client, databaseId } = domain;
const chamada = (fn) => with_rate_limit('finances', fn);

// Data local em AAAA-MM-DD (toISOString fica em UTC e pode cair no dia anterior)
function hoje() {
  const agora = new Date();
  return new Date(agora.getTime() - agora.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Soma n meses a uma data AAAA-MM-DD (dia fixo)
function mais_meses(data, n) {
  const [ano, mes, dia] = data.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1 + n, dia)).toISOString().slice(0, 10);
}

// Devolve a primeira linha com aquele título, ou null
async function linha_por_titulo(database_id, propriedade, titulo) {
  const resposta = await chamada(() =>
    client.databases.query({
      database_id,
      page_size: 1,
      filter: { property: propriedade, title: { equals: titulo } },
    })
  );
  return resposta.results[0] ?? null;
}

async function criar_conta(database_id, nome, tipo, limite) {
  const existente = await linha_por_titulo(database_id, 'Account', nome);
  if (existente) {
    console.log(`🔍 Conta ${nome} já existe — nada alterado`);
    return existente.id;
  }

  const properties = {
    Account: { title: [{ text: { content: nome } }] },
    Tipo: { select: { name: tipo } },
  };
  // Limite só faz sentido em conta Crédito (modelo: contas como instrumentos)
  if (limite !== undefined) properties.Limite = { number: limite };

  const page = await chamada(() => client.pages.create({ parent: { database_id }, properties }));
  console.log(`✅ Conta ${nome} (${tipo})${limite !== undefined ? ` — limite ${limite}` : ''}`);
  return page.id;
}

// Uma linha por parcela, agrupadas pela self-relation Compra (primeira sem relação)
async function criar_compra(database_id, { titulo, conta_id, parcelas, valor_total }) {
  const existente = await linha_por_titulo(database_id, 'Expense', titulo);
  if (existente) {
    console.log(`🔍 "${titulo}" já existe — nada alterado`);
    return;
  }

  const valor = valor_total / parcelas;
  const irmas = [];

  for (let parcela = 1; parcela <= parcelas; parcela++) {
    const properties = {
      Expense: { title: [{ text: { content: titulo } }] },
      Amount: { number: valor },
      'Payment Date': { date: { start: mais_meses(hoje(), parcela - 1) } },
      Date: { date: { start: hoje() } },
      Account: { relation: [{ id: conta_id }] },
      'N Parcela': { number: parcela },
      'Total de Parcelas': { number: parcelas },
    };
    if (irmas.length > 0) properties.Compra = { relation: irmas.map((id) => ({ id })) };

    const page = await chamada(() => client.pages.create({ parent: { database_id }, properties }));
    irmas.push(page.id);
    console.log(
      `✅ ${titulo} — ${parcela}/${parcelas}: R$${valor.toFixed(2)} (vence ${mais_meses(hoje(), parcela - 1)})`
    );
  }
}

// A API não reciprociza self-relation na criação: completa o clique para que
// qualquer parcela encontre as irmãs com "Compra contains <id>"
async function equilibrar_grupo(database_id, titulo) {
  const linhas = [];
  let cursor;
  do {
    const resposta = await chamada(() =>
      client.databases.query({
        database_id,
        page_size: 100,
        start_cursor: cursor,
        filter: { property: 'Expense', title: { equals: titulo } },
      })
    );
    linhas.push(...resposta.results);
    cursor = resposta.has_more ? resposta.next_cursor : undefined;
  } while (cursor);

  const ids = linhas.map((l) => l.id);
  for (const linha of linhas) {
    const atuais = (linha.properties.Compra?.relation ?? []).map((r) => r.id);
    const faltantes = ids.filter((id) => id !== linha.id && !atuais.includes(id));
    if (faltantes.length === 0) continue;

    const nova = [...atuais, ...faltantes].map((id) => ({ id }));
    await chamada(() =>
      client.pages.update({ page_id: linha.id, properties: { Compra: { relation: nova } } })
    );
    console.log(
      `🔗 ${titulo} — parcela ${linha.properties['N Parcela']?.number}: +${faltantes.length} irmã(s)`
    );
  }
}

async function main() {
  console.log('🔍 Descobrindo databases de finances...');
  const databases = await descobrir_databases(client, databaseId);
  const accounts_db = databases['Accounts'];
  const expenses_db = databases['Expenses'];
  if (!accounts_db || !expenses_db) {
    console.log('❌ Faltam Accounts ou Expenses na página de finances');
    process.exit(1);
  }

  const papi = await criar_conta(accounts_db, 'Papi', 'Crédito', 8700);
  await criar_conta(accounts_db, 'Mami', 'Débito');
  await criar_conta(accounts_db, 'Lola', 'Débito');

  await criar_compra(expenses_db, {
    titulo: 'Compra 1',
    conta_id: papi,
    parcelas: 4,
    valor_total: 550,
  });
  await equilibrar_grupo(expenses_db, 'Compra 1');
  await criar_compra(expenses_db, {
    titulo: 'Compra 2',
    conta_id: papi,
    parcelas: 2,
    valor_total: 550,
  });
  await equilibrar_grupo(expenses_db, 'Compra 2');

  console.log('🏁 Seed de finances concluído');
}

main().catch((erro) => {
  console.log(`❌ Erro: ${erro.message}`);
  process.exit(1);
});
