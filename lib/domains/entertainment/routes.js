// Dependências: Express Router e controller de entretenimento
import express from 'express';
import * as controller from './controller.js';

// Roteador Express para o domínio entertainment
const router = express.Router();

// Endpoints REST: CRUD + listagem total + opções de schema
router.get('/', controller.listEntertainment);
router.get('/all', controller.fetchAllEntertainment);
router.get('/options', controller.getOptions);
router.get('/:id', controller.getEntertainment);
router.post('/', controller.createEntertainment);
router.patch('/:id', controller.updateEntertainment);
router.delete('/:id', controller.deleteEntertainment);

export default router;
