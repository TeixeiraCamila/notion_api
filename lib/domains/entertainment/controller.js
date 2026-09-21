/**
 * Controller de entretenimento — CRUD genérico 100% via factory.
 * Sem handlers domain-specific adicionais.
 *
 * Handlers: list, get_all, get_by_id, create, update, delete, get_options
 */
import { create_domain_controller } from '../factory.js';
import * as entertainment_service from './service.js';
import {
  create_entertainment_schema,
  update_entertainment_schema,
  entertainment_id_param_schema,
  list_entertainment_query_schema,
} from './schema.js';

const base = create_domain_controller(entertainment_service, {
  create_schema: create_entertainment_schema,
  update_schema: update_entertainment_schema,
  id_param_schema: entertainment_id_param_schema,
  list_query_schema: list_entertainment_query_schema,
});

export const { list, get_all, get_by_id, create, update, remove, get_options } = base;
