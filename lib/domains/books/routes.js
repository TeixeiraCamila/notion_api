// Dependências: Express Router e controller com handlers das rotas
import express from 'express';
import * as controller from './controller.js';

// Inicializa roteador Express para o domínio books
const router = express.Router();

// Mapeamento declarativo de endpoints REST: GET, POST, PATCH, DELETE com os respectivos controllers
router.get('/', controller.listBooks);
router.get('/all', controller.fetchAllBooks);
router.get('/options', controller.getOptions);
router.get('/stats', controller.getBookStats);
router.get('/:id', controller.getBook);
router.post('/', controller.createBook);
router.patch('/:id', controller.updateBook);
router.delete('/:id', controller.deleteBook);

export default router;
