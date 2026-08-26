/**
 * Controller de entretenimento — CRUD genérico 100% via factory.
 * Sem handlers domain-specific adicionais.
 *
 * Handlers: list, getAll, getById, create, update, delete, getOptions
 */
import { createDomainController } from '../factory.js';
import * as entertainmentService from './service.js';
import {
  createEntertainmentSchema,
  updateEntertainmentSchema,
  entertainmentIdParamSchema,
  listEntertainmentQuerySchema,
} from './schema.js';

const base = createDomainController(entertainmentService, {
  createSchema: createEntertainmentSchema,
  updateSchema: updateEntertainmentSchema,
  idParamSchema: entertainmentIdParamSchema,
  listQuerySchema: listEntertainmentQuerySchema,
});

export const { list, getAll, getById, create, update, remove, getOptions } = base;
