// Schemas Zod do domínio auth — valida o corpo de POST /api/auth/login.
import { z } from 'zod';

// Credencial = email do usuário real do workspace + código de acesso. O nome não
// entra: o email é o identificador único do workspace, o nome pode se repetir.
// O `error` cobre ausência e tipo errado num parâmetro só (Zod 4 unificou
// required_error/invalid_type_error): sem ele o Zod devolve "Invalid input" em inglês.
export const login_schema = z.object({
  email: z
    .string({ error: 'Informe o email.' })
    .trim()
    .email({ message: 'Informe um email válido.' }),
  codigo: z
    .string({ error: 'Informe o código de acesso.' })
    .min(1, { message: 'Informe o código de acesso.' }),
});
