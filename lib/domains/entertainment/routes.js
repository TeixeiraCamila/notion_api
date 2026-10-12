// Rotas de entretenimento: CRUD padrão da factory + PATCH /:id/status e
// /finished-this-year. Escritas exigem sessão válida (Bearer token).
import { Router } from 'express';
import { create_domain_routes } from '../factory.js';
import * as controller from './controller.js';
import { require_auth } from '../auth/middleware.js';

const router = Router();

// Rota específica deve vir ANTES das rotas com parâmetro (:id)
router.get('/finished-this-year', controller.get_finished_this_year);

// CRUD padrão + middlewares de escrita
const crud_router = create_domain_routes(controller, {
  write_middlewares: [require_auth],
});

router.use(crud_router);

// PATCH custom com :id
router.patch('/:id/status', require_auth, controller.update_status);

export default router;
