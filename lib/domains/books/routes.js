/**
 * Rotas de livros — CRUD padrão (factory) + rota domain-specific GET /stats.
 *
 * Rotas padrão: GET /, GET /all, GET /options, GET /:id, POST /, PATCH /:id, DELETE /:id
 * Extensão:     GET /stats → estatísticas agregadas
 */
import { createDomainRoutes } from '../factory.js';
import * as controller from './controller.js';

const router = createDomainRoutes(controller);

// Extensão domain-specific: estatísticas agregadas (não existe em entertainment)
router.get('/stats', controller.getStats);

export default router;
