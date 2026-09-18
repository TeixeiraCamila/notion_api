// Controller do domínio auth — valida a entrada (Zod) e delega ao service.
// Sem try/catch: o Express 5 repassa rejeições ao errorHandler global.
import { loginSchema } from './schema.js';
import { formatZodError } from '../shared/validation.js';
import { login as doLogin } from './service.js';

export async function handleLogin(req, res) {
  const v = loginSchema.safeParse(req.body);
  if (!v.success) return res.status(400).json(formatZodError(v.error));
  res.json(await doLogin(v.data));
}

// GET /api/auth/me — devolve a identidade da sessão (protegido por requireAuth)
export async function handleMe(req, res) {
  res.json({
    user: {
      id: req.user.sub,
      name: req.user.name,
      nivel: req.user.nivel,
    },
  });
}