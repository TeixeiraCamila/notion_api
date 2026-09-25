/**
 * Rotas de entretenimento — CRUD padrão via factory + PATCH /:id/status.
 *
 * Padrão: GET /, GET /all, GET /options, GET /:id, POST /, PATCH /:id, DELETE /:id
 * Escritas: todas exigem sessão válida (Bearer token do /api/auth/login)
 */
import { create_domain_routes } from '../factory.js';
import * as controller from './controller.js';
import { require_auth } from '../auth/middleware.js';

// require_auth entra na factory: protege de uma vez as escritas do CRUD padrão
const router = create_domain_routes(controller, {
  write_middlewares: [require_auth],
});

// Sem conflito com PATCH /:id: o Express casa por segmento, e '/:id/status' tem dois
router.patch('/:id/status', require_auth, controller.update_status);

export default router;
