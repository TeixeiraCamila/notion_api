// Schemas Zod do domínio auth — valida o corpo de POST /api/auth/login.
import { z } from 'zod';

export const login_schema = z
  .object({
    name: z.string().trim().min(1, { message: 'Informe o nome ou o email.' }).optional(),
    email: z.string().trim().email({ message: 'Informe um email válido.' }).optional(),
    codigo: z.string().min(1, { message: 'Informe o código de acesso.' }),
  })
  .refine((data) => data.name || data.email, {
    message: 'Informe o nome ou o email.',
    path: ['name'],
  });
