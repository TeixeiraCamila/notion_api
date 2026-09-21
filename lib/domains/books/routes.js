/**
 * Rotas de livros — CRUD padrão (factory) + rota domain-specific GET /stats.
 *
 * Rotas padrão: GET /, GET /all, GET /options, GET /:id, POST /, PATCH /:id, DELETE /:id
 * Extensão:     GET /stats → estatísticas agregadas (registrada ANTES de /:id)
 */
import { create_domain_routes } from '../factory.js';
import * as controller from './controller.js';
import { require_auth } from '../auth/middleware.js';

// Rotas padrão + GET /stats injetado antes de /:id (senão "stats" vira o parâmetro :id)
const router = create_domain_routes(controller, {
  '/stats': controller.get_stats,
});

// Escritas exigem sessão válida (Bearer token do /api/auth/login)
router.post('/', require_auth, controller.create);
router.patch('/:id', require_auth, controller.update);
router.delete('/:id', require_auth, controller.remove);

export default router;
