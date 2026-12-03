// Registro centralizado de domínios com configuração de variáveis de ambiente
// e sub-rotas documentadas (paths e filtros de exemplo).
const domains = [
  {
    name: 'books',
    required_env_vars: ['NOTION_BOOKS_API_KEY', 'NOTION_BOOKS_DATABASE_ID'],
    base_path: '/api/books',
    subdomains: [
      'GET /api/books',
      'GET /api/books?status=Reading&pageSize=10',
      'GET /api/books?genres=Fantasy,Horror',
      'GET /api/books?search=herbert&searchBy=author',
      'GET /api/books/all',
      'GET /api/books/options',
      'GET /api/books/stats',
      'GET /api/books/finished-this-year?year=2026&pageSize=10',
      'GET /api/books/:id',
      'POST /api/books',
      'PATCH /api/books/:id',
      'DELETE /api/books/:id',
    ],
  },
  {
    name: 'entertainment',
    required_env_vars: ['NOTION_ENTERTAINMENT_API_KEY', 'NOTION_ENTERTAINMENT_DATABASE_ID'],
    base_path: '/api/entertainment',
    subdomains: [
      'GET /api/entertainment',
      'GET /api/entertainment?status=Watching&pageSize=10',
      'GET /api/entertainment?studios=Ghibli,Film%20House',
      'GET /api/entertainment/all',
      'GET /api/entertainment/options',
      'GET /api/entertainment/finished-this-year?year=2026&pageSize=10',
      'GET /api/entertainment/:id',
      'POST /api/entertainment',
      'PATCH /api/entertainment/:id',
      'PATCH /api/entertainment/:id/status',
      'DELETE /api/entertainment/:id',
    ],
  },
  {
    name: 'finances',
    required_env_vars: ['NOTION_FINANCES_API_KEY', 'NOTION_FINANCES_DATABASE_ID'],
    base_path: '/api/finances',
    subdomains: [
      'GET /api/finances',
      'GET /api/finances/cartao?mes=2026-10',
      'GET /api/finances/stats/cashflow',
      'GET /api/finances/stats/categories',
      'GET /api/finances/stats/resumo',
      'GET /api/finances/accounts/resumo?mes=2026-10',
      'GET /api/finances/accounts/:id/resumo?mes=2026-10',
      'GET /api/finances/expenses?metodo=credito&conta=Papi&de=2026-10-01&ate=2026-10-31',
      'GET /api/finances/expenses/ano/2026',
      'GET /api/finances/expenses/all',
      'GET /api/finances/expenses/options',
      'GET /api/finances/expenses/:id',
      'POST /api/finances/expenses',
      'POST /api/finances/expenses/installments',
      'PATCH /api/finances/expenses/:id',
      'DELETE /api/finances/expenses/:id',
      'GET /api/finances/incomes?conta=Mami&de=2026-10-01&ate=2026-10-31',
      'GET /api/finances/incomes/ano/2026',
      'GET /api/finances/incomes/all',
      'GET /api/finances/incomes/options',
      'GET /api/finances/incomes/:id',
      'POST /api/finances/incomes',
      'PATCH /api/finances/incomes/:id',
      'DELETE /api/finances/incomes/:id',
      'GET /api/finances/transfers?contaOrigem=Mami&contaDestino=Papi',
      'GET /api/finances/transfers/all',
      'GET /api/finances/transfers/options',
      'GET /api/finances/transfers/:id',
      'POST /api/finances/transfers',
      'PATCH /api/finances/transfers/:id',
      'DELETE /api/finances/transfers/:id',
      'GET /api/finances/accounts',
      'GET /api/finances/accounts/all',
      'GET /api/finances/accounts/:id',
      'GET /api/finances/categories',
      'GET /api/finances/categories/all',
      'GET /api/finances/categories/:id',
      'POST /api/finances/categories',
      'PATCH /api/finances/categories/:id',
      'DELETE /api/finances/categories/:id',
    ],
  },
];

// Verifica se um domínio está ativo baseado nas env vars configuradas
function is_domain_active(domain) {
  return domain.required_env_vars.every((env_var) => process.env[env_var]);
}

// Retorna lista filtrada de domínios que possuem configuração válida no .env,
// incluindo a rota base e as sub-rotas com filtros de exemplo.
export function get_domains_info() {
  return domains.map((domain) => ({
    name: domain.name,
    active: is_domain_active(domain),
    base_path: domain.base_path,
    subdomains: domain.subdomains,
  }));
}
