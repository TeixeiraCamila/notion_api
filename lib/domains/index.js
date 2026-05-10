import { getClient } from '../client.js'

import booksDomain from './books/index.js'
import entertainmentDomain from './entertainment/index.js'
import usersDomain from './shared/users.js'

const domains = [
  {
    name: 'books',
    module: booksDomain,
    requiredEnvVars: ['NOTION_BOOKS_API_KEY', 'NOTION_BOOKS_DATABASE_ID']
  },
  {
    name: 'entertainment',
    module: entertainmentDomain,
    requiredEnvVars: ['NOTION_ENTERTAINMENT_API_KEY', 'NOTION_ENTERTAINMENT_DATABASE_ID']
  },
  {
    name: 'users',
    module: usersDomain,
    requiredEnvVars: []
  }
]

function isDomainActive(domain) {
  if (domain.name === 'users') {
    const booksActive = getClient('books') !== null
    const entertainmentActive = getClient('entertainment') !== null
    return booksActive || entertainmentActive
  }

  return domain.requiredEnvVars.every(envVar => process.env[envVar])
}

export function getActiveDomains() {
  return domains.filter(domain => {
    const active = isDomainActive(domain)
    if (active) {
      console.log(`📦 Domínio [${domain.name}] ativado`)
    }
    return active
  })
}

export function registerDomains(app) {
  const activeDomains = getActiveDomains()

  if (activeDomains.length === 0) {
    console.warn('⚠️ Nenhum domínio ativo! Defina as variáveis de ambiente no .env')
    return
  }

  activeDomains.forEach(domain => {
    const { router, basePath } = domain.module

    app.use(basePath, router)
    console.log(`🔗 Rotas [${basePath}] registradas para domínio [${domain.name}]`)
  })
}

export function getDomainsInfo() {
  return domains.map(domain => ({
    name: domain.name,
    active: isDomainActive(domain),
    // basePath: domain.module.basePath || `/api/${domain.name}`
  }))
}