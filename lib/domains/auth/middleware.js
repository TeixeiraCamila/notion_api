// Middleware de autenticação — exige Bearer token válido e anexa o payload em req.user.
// Usado nas rotas de escrita e no GET /api/auth/me.
import { verify_token } from './token.js';
import { AuthenticationError } from '../../errors.js';

export function require_auth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return next(new AuthenticationError('Autenticação necessária'));
  }

  try {
    req.user = verify_token(token);
    return next();
  } catch (error) {
    return next(error);
  }
}
