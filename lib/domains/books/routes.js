// Rotas de livros: CRUD padrão da factory + GET /stats e /finished-this-year
// (extras fixas registradas antes de /:id). Escritas exigem sessão válida.
import { create_domain_routes } from '../factory.js';
import * as controller from './controller.js';
import { require_auth } from '../auth/middleware.js';

// Escritas exigem require_auth na própria factory: registros posteriores seriam
// inalcançáveis, porque o Express casa a primeira camada cadastrada no path.
const router = create_domain_routes(controller, {
  extra_get_routes: {
    '/stats': controller.get_stats,
    '/finished-this-year': controller.get_finished_this_year, //?year=2026
  },
  write_middlewares: [require_auth],
});

export default router;
