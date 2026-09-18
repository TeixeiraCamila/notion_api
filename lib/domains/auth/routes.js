// Rotas do domínio auth — autenticação e revalidação de sessão.
import express from 'express';
import { handleLogin, handleMe } from './controller.js';
import { requireAuth } from './middleware.js';

const router = express.Router();

router.post('/login', handleLogin);
router.get('/me', requireAuth, handleMe);

export default router;