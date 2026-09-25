/**
 * Rotas de entretenimento — CRUD padrão via factory + PATCH /:id/status.
 *
 * Padrão: GET /, GET /all, GET /options, GET /:id, POST /, PATCH /:id, DELETE /:id
 */
import { create_domain_routes } from '../factory.js';
import * as controller from './controller.js';

const router = create_domain_routes(controller);

// Sem conflito com PATCH /:id: o Express casa por segmento, e '/:id/status' tem dois
router.patch('/:id/status', controller.update_status);

export default router;
