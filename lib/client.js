import { Client } from '@notionhq/client'
import NodeCache from 'node-cache'

// Cache: 5min TTL, cleanup a cada 60s
const myCache = new NodeCache({ stdTTL: 300, checkperiod: 60 })

// Clientes instanciados por domínio
const clients = {}

/**
 * Retorna cliente Notion para um domínio específico.
 * @param {string} domain - 'books' ou 'entertainment'
 * @returns {object|null} - { client, databaseId } ou null se não configurado
 * @example const { client, databaseId } = getClient('books')
 */
function getClient(domain) {
  const apiKey = process.env[`NOTION_${domain.toUpperCase()}_API_KEY`]
  const dbId = process.env[`NOTION_${domain.toUpperCase()}_DATABASE_ID`]

  if (!apiKey || !dbId) return null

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
 * Retorna cliente para operações de usuário (notion.users.*).
 * Usa o primeiro domínio disponível (books ou entertainment).
 * @returns {Client|null}
 */
function getUserClient() {
  const booksClient = getClient('books')
  if (booksClient) return booksClient.client

  const entertainmentClient = getClient('entertainment')
  if (entertainmentClient) return entertainmentClient.client

  return null
}

/**
 * Limpa o cache global.
 * Chamar após create/update/delete para invalidar cache.
 */
function clearCache() {
  console.log('🧹 Limpando cache global...')
  myCache.flushAll()
}

function getCache() {
  return myCache
}

export { getClient, getUserClient, clearCache, getCache }