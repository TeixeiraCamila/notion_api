/**
 * Rotas de entretenimento — CRUD padrão 100% via factory.
 * Sem extensões domain-specific.
 *
 * Rotas: GET /, GET /all, GET /options, GET /:id, POST /, PATCH /:id, DELETE /:id
 */
import { create_domain_routes } from '../factory.js';
import * as controller from './controller.js';

export default create_domain_routes(controller);
