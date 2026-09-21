// Controller do domínio auth — valida a entrada (Zod) e delega ao service.
// Sem try/catch: o Express 5 repassa rejeições ao error_handler global.
import { login_schema } from './schema.js';
import { format_zod_error } from '../shared/validation.js';
import { login as do_login } from './service.js';

export async function handle_login(req, res) {
  const v = login_schema.safeParse(req.body);
  if (!v.success) return res.status(400).json(format_zod_error(v.error));
  res.json(await do_login(v.data));
}

// GET /api/auth/me — devolve a identidade da sessão (protegido por require_auth)
export async function handle_me(req, res) {
  res.json({
    user: {
      id: req.user.sub,
      name: req.user.name,
      nivel: req.user.nivel,
    },
  });
}
