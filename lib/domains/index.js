import { getClient } from '../client.js'

// Importa módulos de todos os domínios disponíveis na aplicação
import booksDomain from './books/index.js'
import entertainmentDomain from './entertainment/index.js'
import usersDomain from './shared/users.js'

// Registro centralizado de domínios com configuração de variáveis de ambiente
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

// Verifica se um domínio está ativo baseado nas env vars configuradas
function isDomainActive(domain) {
  // Domínio "users" é ativo se qualquer outro domínio estiver configurado (fallback)
  if (domain.name === 'users') {
    const booksActive = getClient('books') !== null
    const entertainmentActive = getClient('entertainment') !== null
    return booksActive || entertainmentActive
  }

  return domain.requiredEnvVars.every(envVar => process.env[envVar])
}

// Retorna lista filtrada de domínios que possuem configuração válida no .env
export function getActiveDomains() {
  return domains.filter(domain => {
    const active = isDomainActive(domain)
    if (active) {
      console.log(`📦 Domínio [${domain.name}] ativado`)
    }
    return active
  })
}

// Registra rotas de todos os domínios ativos no app Express
export function registerDomains(app) {
  const activeDomains = getActiveDomains()

  if (activeDomains.length === 0) {
    console.warn('⚠️ Nenhum domínio ativo! Defina as variáveis de ambiente no .env')
    return
  }

  // Monta cada roteador no basePath correspondente
  activeDomains.forEach(domain => {
    const { router, basePath } = domain.module

    app.use(basePath, router)
    console.log(`🔗 Rotas [${basePath}] registradas para domínio [${domain.name}]`)
  })
}

// Retorna metadados de todos os domínios com status de atividade
export function getDomainsInfo() {
  return domains.map(domain => ({
    name: domain.name,
    active: isDomainActive(domain),
  }))
}