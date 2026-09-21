// Rotas do domínio auth — autenticação e revalidação de sessão.
import express from 'express';
import { handle_login, handle_me } from './controller.js';
import { require_auth } from './middleware.js';

const router = express.Router();

router.post('/login', handle_login);
router.get('/me', require_auth, handle_me);

export default router;
