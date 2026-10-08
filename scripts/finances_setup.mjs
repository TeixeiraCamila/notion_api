// Ajusta finances ao modelo "contas como instrumentos": método mora no Tipo da conta, fatura é transferência.
// Idempotente: cria o que falta, remove o que saiu do modelo e renomeia Parcela Atual → N Parcela.
import 'dotenv/config';
import { Client } from '@notionhq/client';
import { descobrir_databases } from '../lib/domains/finances/discovery.js';

const api_key = process.env.NOTION_FINANCES_API_KEY;
const root_id = process.env.NOTION_FINANCES_DATABASE_ID;

if (!api_key || !root_id) {
  console.log('❌ NOTION_FINANCES_API_KEY e NOTION_FINANCES_DATABASE_ID são obrigatórias no .env');
  process.exit(1);
}

const client = new Client({ auth: api_key });

// Garante uma property select, mesclando options ausentes sem tocar nas existentes
async function garantir_select(database_id, nome, options) {
  const db = await client.databases.retrieve({ database_id });
  const atual = db.properties?.[nome];

  if (!atual) {
    await client.databases.update({
      database_id,
      properties: { [nome]: { select: { options } } },
    });
    console.log(`✅ [${nome}] criada (select: ${options.map((o) => o.name).join(', ')})`);
    return;
  }

  if (atual.type !== 'select') {
    console.log(`❌ [${nome}] já existe com tipo "${atual.type}" — nada alterado (conflito)`);
    return;
  }

  const existentes = atual.select?.options ?? [];
  const faltantes = options.filter((o) => !existentes.some((e) => e.name === o.name));
  if (faltantes.length === 0) {
    console.log(`🔍 [${nome}] já existe com todas as opções — nada alterado`);
    return;
  }

  await client.databases.update({
    database_id,
    properties: { [nome]: { select: { options: [...existentes, ...faltantes] } } },
  });
  console.log(`✅ [${nome}] opções adicionadas: ${faltantes.map((o) => o.name).join(', ')}`);
}

// Garante uma property number (só cria se faltar; tipo diferente é conflito e não vira)
async function garantir_number(database_id, nome) {
  const db = await client.databases.retrieve({ database_id });
  const atual = db.properties?.[nome];

  if (!atual) {
    await client.databases.update({
      database_id,
      properties: { [nome]: { number: {} } },
    });
    console.log(`✅ [${nome}] criada (number)`);
    return;
  }

  if (atual.type !== 'number') {
    console.log(`❌ [${nome}] já existe com tipo "${atual.type}" — nada alterado (conflito)`);
  } else {
    console.log(`🔍 [${nome}] já existe — nada alterado`);
  }
}

// Self-relation para agrupar as parcelas de uma compra (uma linha por parcela, sem sufixo no título)
async function garantir_self_relation(database_id, nome) {
  const db = await client.databases.retrieve({ database_id });
  const atual = db.properties?.[nome];

  if (atual) {
    const mesmo_alvo = atual.type === 'relation' && atual.relation?.database_id === database_id;
    console.log(
      mesmo_alvo
        ? `🔍 [${nome}] já existe — nada alterado`
        : `❌ [${nome}] já existe com tipo/alvo diferente — nada alterado (conflito)`
    );
    return;
  }

  await client.databases.update({
    database_id,
    properties: { [nome]: { relation: { database_id, single_property: {} } } },
  });
  console.log(`✅ [${nome}] criada (self-relation → Expenses)`);
}

// Remove uma property do modelo antigo (null = delete na API do Notion)
async function remover_property(database_id, nome) {
  const db = await client.databases.retrieve({ database_id });
  if (!db.properties?.[nome]) {
    console.log(`🔍 [${nome}] já está fora do modelo — nada alterado`);
    return;
  }
  await client.databases.update({ database_id, properties: { [nome]: null } });
  console.log(`❌ [${nome}] removida`);
}

// Remove Método só se nenhuma linha o usa: apagar com valores dentro destruiria dado sem backup
async function remover_metodo_com_guarda(database_id) {
  const db = await client.databases.retrieve({ database_id });
  if (!db.properties?.['Método']) {
    console.log(`🔍 [Método] já está fora do modelo — nada alterado`);
    return;
  }

  const usado = await client.databases.query({
    database_id,
    page_size: 100,
    filter: { property: 'Método', select: { is_not_empty: true } },
  });
  if (usado.results.length > 0) {
    console.log(
      `❌ [Método] ${usado.results.length} linha(s) ainda usam o campo — limpe os valores no Notion e rode de novo`
    );
    return;
  }

  await remover_property(database_id, 'Método');
}

// Renomeia preservando a config do tipo (a API não tem operação de rename direta)
async function renomear_property(database_id, nome, novo_nome) {
  const db = await client.databases.retrieve({ database_id });
  const atual = db.properties?.[nome];

  if (!atual) {
    console.log(
      db.properties?.[novo_nome]
        ? `🔍 [${novo_nome}] já existe com o nome novo — nada alterado`
        : `❌ [${nome}] não existe — nada alterado`
    );
    return;
  }

  const configs = {
    number: { number: { format: atual.number?.format } },
    select: { select: { options: atual.select?.options } },
  };
  const payload = configs[atual.type];
  if (!payload) {
    console.log(`❌ [${nome}] tipo "${atual.type}" não suporta renomear neste script`);
    return;
  }

  await client.databases.update({
    database_id,
    properties: { [nome]: { ...payload, name: novo_nome } },
  });
  console.log(`✅ [${nome}] renomeada para [${novo_nome}]`);
}

async function main() {
  console.log('🔍 Descobrindo databases na página de finances...');
  const databases = await descobrir_databases(client, root_id);
  console.log(`   Encontradas: ${Object.keys(databases).join(', ') || 'nenhuma'}`);

  const expenses = databases['Expenses'];
  const accounts = databases['Accounts'];
  if (!expenses || !accounts) {
    console.log(
      `❌ Faltam databases${!expenses ? ' Expenses' : ''}${!accounts ? ' Accounts' : ''} na página`
    );
    process.exit(1);
  }

  // Compra: agrupa parcelas; fatura nunca é despesa (é transferência banco → cartão)
  await garantir_self_relation(expenses, 'Compra');

  // Fórmulas legadas com semântica errada (Total = Amount × tp; a balança é calculada pela API)
  await remover_property(expenses, 'Total');
  await remover_property(expenses, 'Final Date');

  // Método sai: débito/crédito vem do Tipo da conta (fonte única)
  await remover_metodo_com_guarda(expenses);

  // Nome da parcela alinhado ao modelo (N = qual parcela da compra)
  await renomear_property(expenses, 'Parcela Atual', 'N Parcela');

  // Tipo da conta: só as de Crédito usam Limite/Dia Fechamento/Dia Vencimento
  await garantir_select(accounts, 'Tipo', [
    { name: 'Débito', color: 'blue' },
    { name: 'Crédito', color: 'orange' },
  ]);

  // Campos de cartão: Accounts é onde os cartões são nomeados como linhas
  await garantir_number(accounts, 'Limite');
  await garantir_number(accounts, 'Dia Fechamento');
  await garantir_number(accounts, 'Dia Vencimento');

  console.log('🏁 Setup de finances concluído');
}

main().catch((erro) => {
  console.log(`❌ Erro: ${erro.message}`);
  process.exit(1);
});
