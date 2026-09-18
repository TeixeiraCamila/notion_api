import { getClient } from '../client.js';

// Registro centralizado de domínios com configuração de variáveis de ambiente
const domains = [
  {
    name: 'books',
    requiredEnvVars: ['NOTION_BOOKS_API_KEY', 'NOTION_BOOKS_DATABASE_ID'],
  },
  {
    name: 'entertainment',
    requiredEnvVars: ['NOTION_ENTERTAINMENT_API_KEY', 'NOTION_ENTERTAINMENT_DATABASE_ID'],
  },
  {
    name: 'users',
    requiredEnvVars: [],
  },
  {
    name: 'auth',
    requiredEnvVars: ['AUTH_ACCESS_CODE', 'AUTH_JWT_SECRET'],
  },
];

// Verifica se um domínio está ativo baseado nas env vars configuradas
function isDomainActive(domain) {
  // Domínio "users" é ativo se qualquer outro domínio estiver configurado (fallback)
  if (domain.name === 'users') {
    const booksActive = getClient('books') !== null;
    const entertainmentActive = getClient('entertainment') !== null;
    return booksActive || entertainmentActive;
  }

  return domain.requiredEnvVars.every((envVar) => process.env[envVar]);
}

// Retorna lista filtrada de domínios que possuem configuração válida no .env
export function getDomainsInfo() {
  return domains.map((domain) => ({
    name: domain.name,
    active: isDomainActive(domain),
  }));
}
