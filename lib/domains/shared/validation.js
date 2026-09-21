/**
 * Utilitário de validação compartilhado entre domínios.
 * Centraliza format_zod_error — antes duplicado em books/schema.js e entertainment/schema.js.
 */

/**
 * Formata erro do Zod em estrutura padronizada para resposta HTTP.
 *
 * @param {import('zod').ZodError} error - Erro retornado por safeParse()
 * @returns {{ error: string, message: string, details: Array<{ path: string, message: string }> }}
 */
export function format_zod_error(error) {
  return {
    error: 'Validation Error',
    message: error.errors?.[0]?.message || 'Dados inválidos',
    details: error.errors?.map((e) => ({
      path: e.path.join('.'),
      message: e.message,
    })),
  };
}
