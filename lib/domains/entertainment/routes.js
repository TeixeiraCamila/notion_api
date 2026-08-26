/**
 * Rotas de entretenimento — CRUD padrão 100% via factory.
 * Sem extensões domain-specific.
 *
 * Rotas: GET /, GET /all, GET /options, GET /:id, POST /, PATCH /:id, DELETE /:id
 */
import { createDomainRoutes } from '../factory.js';
import * as controller from './controller.js';

export default createDomainRoutes(controller);
