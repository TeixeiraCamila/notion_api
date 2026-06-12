// Dependências: Notion SDK oficial e node-cache para cache em memória
import { Client } from '@notionhq/client'
import NodeCache from 'node-cache'

// Cache global com TTL de 5 minutos e limpeza automática a cada 60s
const myCache = new NodeCache({ stdTTL: 300, checkperiod: 60 })

// Cache singleton de clientes Notion, um por domínio (books, entertainment)
const clients = {}

/**
 * Função: obtém ou cria cliente Notion para um domínio específico.
 * Lê credenciais do .env seguindo padrão NOTION_{DOMINIO}_API_KEY e _DATABASE_ID.
 * Retorna { client, databaseId } ou null se não configurado.
 */
function getClient(domain) {
  const apiKey = process.env[`NOTION_${domain.toUpperCase()}_API_KEY`]
  const dbId = process.env[`NOTION_${domain.toUpperCase()}_DATABASE_ID`]

  if (!apiKey || !dbId) return null

  // Singleton: reutiliza cliente já instanciado para evitar múltiplas conexões
  if (!clients[domain]) {
    clients[domain] = {
      client: new Client({ auth: apiKey }),
      databaseId: dbId
    }
    console.log(`✅ Cliente Notion [${domain}] configurado`)
  }

  return clients[domain]
}

/**
 * Função: retorna cliente Notion para operações de usuário (notion.users.*).
 * Usa o primeiro domínio disponível como fallback para consultas de usuário.
 */
function getUserClient() {
  const booksClient = getClient('books')
  if (booksClient) return booksClient.client

  const entertainmentClient = getClient('entertainment')
  if (entertainmentClient) return entertainmentClient.client

  return null
}

/**
 * Função: invalida todo o cache global — chamada após create/update/delete.
 * Garante que dados frescos sejam buscados após mutações.
 */
function clearCache() {
  console.log('🧹 Limpando cache global...')
  myCache.flushAll()
}

// Getter para expor a instância do cache para os serviços
function getCache() {
  return myCache
}

export { getClient, getUserClient, clearCache, getCache }