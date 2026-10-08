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
    name: 'finances',
    required_env_vars: ['NOTION_FINANCES_API_KEY', 'NOTION_FINANCES_DATABASE_ID'],
  },
  {
    name: 'auth',
    required_env_vars: ['AUTH_ACCESS_CODE', 'AUTH_JWT_SECRET'],
  },
];

// Verifica se um domínio está ativo baseado nas env vars configuradas
function is_domain_active(domain) {
  return domain.required_env_vars.every((env_var) => process.env[env_var]);
}

// Retorna lista filtrada de domínios que possuem configuração válida no .env
export function get_domains_info() {
  return domains.map((domain) => ({
    name: domain.name,
    active: is_domain_active(domain),
  }));
}
