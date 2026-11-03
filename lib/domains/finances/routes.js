// Rotas do domínio finances: sub-routers por recurso + GET /cartao.
// Escritas (expenses/incomes/transfers/categories) exigem Bearer token;
// accounts é somente leitura; /cartao é leitura pública.
import express from 'express';
import { create_domain_routes } from '../factory.js';
import { require_auth } from '../auth/middleware.js';
import * as controller from './controller.js';

const router = express.Router();

const write_middlewares = [require_auth];

// Raiz: índice dos sub-recursos do domínio (multi-database não tem lista única)
router.get('/', (req, res) => {
  res.json({
    data: {
      resources: ['expenses', 'incomes', 'transfers', 'accounts', 'categories'],
      cartao: '/api/finances/cartao',
      resumoConta: '/api/finances/accounts/resumo?mes=AAAA-MM&id=UUID (opcional)',
      stats: [
        '/api/finances/stats/cashflow',
        '/api/finances/stats/categories',
        '/api/finances/stats/resumo',
      ],
    },
  });
});

router.get('/cartao', controller.get_cartao_handler);

router.get('/stats/cashflow', controller.get_cashflow_stats_handler);
router.get('/stats/categories', controller.get_categories_stats_handler);
router.get('/stats/resumo', controller.get_resumo_stats_handler);
router.get('/accounts/resumo', controller.get_account_month_summary_handler);
router.get('/accounts/:id/resumo', controller.get_account_month_summary_handler);

// POST /expenses/installments — escrita, exige Bearer token. Registrada antes
// dos sub-routers (a primeira camada que casa o path ganha).
router.post(
  '/expenses/installments',
  ...write_middlewares,
  controller.create_expenses_installments_handler
);

router.use(
  '/expenses',
  create_domain_routes(controller.expenses_controller, {
    write_middlewares,
    // /ano/:ano via extra_get_routes: a factory registra antes de /:id
    extra_get_routes: { '/ano/:ano': controller.get_expenses_by_year_handler },
  })
);

router.use(
  '/incomes',
  create_domain_routes(controller.incomes_controller, {
    write_middlewares,
    // /ano/:ano via extra_get_routes: a factory registra antes de /:id
    extra_get_routes: { '/ano/:ano': controller.get_incomes_by_year_handler },
  })
);

router.use(
  '/transfers',
  create_domain_routes(controller.transfers_controller, { write_middlewares })
);

router.use('/accounts', create_domain_routes(controller.accounts_controller, { read_only: true }));

router.use(
  '/categories',
  create_domain_routes(controller.categories_controller, { write_middlewares })
);

export default router;
