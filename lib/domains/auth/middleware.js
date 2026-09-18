// Middleware de autenticação — exige Bearer token válido e anexa o payload em req.user.
// Usado nas rotas de escrita e no GET /api/auth/me.
import { verifyToken } from './token.js';
import { AuthenticationError } from '../../errors.js';

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return next(new AuthenticationError('Autenticação necessária'));
  }

  try {
    req.user = verifyToken(token);
    return next();
  } catch (error) {
    return next(error);
  }
}