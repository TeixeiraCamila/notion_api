import { get_client } from '../client.js';

// Registro centralizado de domínios com configuração de variáveis de ambiente
const domains = [
  {
    name: 'books',
    required_env_vars: ['NOTION_BOOKS_API_KEY', 'NOTION_BOOKS_DATABASE_ID'],
  },
  {
    name: 'entertainment',
    required_env_vars: ['NOTION_ENTERTAINMENT_API_KEY', 'NOTION_ENTERTAINMENT_DATABASE_ID'],
  },
  {
    name: 'users',
    required_env_vars: [],
  },
  {
    name: 'auth',
    required_env_vars: ['AUTH_ACCESS_CODE', 'AUTH_JWT_SECRET'],
  },
];

// Verifica se um domínio está ativo baseado nas env vars configuradas
function is_domain_active(domain) {
  // Domínio "users" é ativo se qualquer outro domínio estiver configurado (fallback)
  if (domain.name === 'users') {
    const books_active = get_client('books') !== null;
    const entertainment_active = get_client('entertainment') !== null;
    return books_active || entertainment_active;
  }

  return domain.required_env_vars.every((env_var) => process.env[env_var]);
}

// Retorna lista filtrada de domínios que possuem configuração válida no .env
export function get_domains_info() {
  return domains.map((domain) => ({
    name: domain.name,
    active: is_domain_active(domain),
  }));
}
