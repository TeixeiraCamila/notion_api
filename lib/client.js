import { Client } from '@notionhq/client';
import NodeCache from 'node-cache';
import { with_rate_limit } from './rateLimiter.js';

// Cache global com TTL de 5 minutos e limpeza automática a cada 60s
const my_cache = new NodeCache({ stdTTL: 300, checkperiod: 60 });

// Cache singleton de clientes Notion, um por domínio (books, entertainment)
const clients = {};

/**
 * Função: obtém ou cria cliente Notion para um domínio específico.
 * Lê credenciais do .env seguindo padrão NOTION_{DOMINIO}_API_KEY e _DATABASE_ID.
 * Retorna { client, databaseId } ou null se não configurado.
 */
function get_client(domain) {
  const api_key = process.env[`NOTION_${domain.toUpperCase()}_API_KEY`];
  const db_id = process.env[`NOTION_${domain.toUpperCase()}_DATABASE_ID`];

  if (!api_key || !db_id) return null;

  // Singleton: reutiliza cliente já instanciado para evitar múltiplas conexões
  if (!clients[domain]) {
    clients[domain] = {
      client: new Client({
        auth: api_key,
        retry: {
          maxRetries: 4,
          initialRetryDelayMs: 500,
          maxRetryDelayMs: 30000,
        },
      }),
      databaseId: db_id,
    };
    console.log(`✅ Cliente Notion [${domain}] configurado`);
  }

  return clients[domain];
}

/**
 * Função: retorna cliente Notion para operações de usuário (notion.users.*).
 * Usa o primeiro domínio disponível como fallback para consultas de usuário.
 */
function get_user_client() {
  const books_client = get_client('books');
  if (books_client) return books_client.client;

  const entertainment_client = get_client('entertainment');
  if (entertainment_client) return entertainment_client.client;

  return null;
}

/**
 * Função: invalida todo o cache global — chamada após create/update/delete.
 * Garante que dados frescos sejam buscados após mutações.
 */
function clear_cache(prefix) {
  const keys = my_cache.keys().filter((key) => key.startsWith(prefix));
  if (keys.length > 0) {
    my_cache.del(keys);
    console.log(`🧹 Cache [${prefix}*] invalidado: ${keys.length} chaves`);
  }
}

// Getter para expor a instância do cache para os serviços
function get_cache() {
  return my_cache;
}

// Embrulha uma chamada ao Notion com o rate limiter do domínio.
// O limiter espaça as chamadas para respeitar o limite de 3 req/s do Notion.
function limited_client_call(domain, fn) {
  return with_rate_limit(domain, fn);
}

export { get_client, get_user_client, clear_cache, get_cache, limited_client_call };
