// Schemas Zod do domínio auth — valida o corpo de POST /api/auth/login.
import { z } from 'zod';

// Credencial = email do usuário real do workspace + código de acesso. O nome não
// entra (o email é o identificador único). O `error` cobre ausência e tipo errado
// num parâmetro só e evita o "Invalid input" em inglês do Zod.
export const login_schema = z.object({
  email: z
    .string({ error: 'Informe o email.' })
    .trim()
    .email({ message: 'Informe um email válido.' }),
  codigo: z
    .string({ error: 'Informe o código de acesso.' })
    .min(1, { message: 'Informe o código de acesso.' }),
});
