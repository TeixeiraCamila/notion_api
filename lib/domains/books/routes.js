/**
 * Rotas de livros — CRUD padrão (factory) + rota domain-specific GET /stats.
 *
 * Rotas padrão: GET /, GET /all, GET /options, GET /:id, POST /, PATCH /:id, DELETE /:id
 * Extensão:     GET /stats → estatísticas agregadas
 */
import { createDomainRoutes } from '../factory.js';
import * as controller from './controller.js';
import { requireAuth } from '../auth/middleware.js';

const router = createDomainRoutes(controller);

// Extensão domain-specific: estatísticas agregadas (não existe em entertainment)
router.get('/stats', controller.getStats);

// Escritas exigem sessão válida (Bearer token do /api/auth/login)
router.post('/', requireAuth, controller.create);
router.patch('/:id', requireAuth, controller.update);
router.delete('/:id', requireAuth, controller.remove);

export default router;
