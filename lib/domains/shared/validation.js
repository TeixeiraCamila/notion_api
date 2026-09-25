/**
 * Utilitário de validação compartilhado entre domínios.
 * Centraliza format_zod_error — antes duplicado em books/schema.js e entertainment/schema.js.
 */

/**
 * Formata erro do Zod em estrutura padronizada para resposta HTTP.
 * Usa `issues` e não `errors`: o apelido foi removido no Zod 4 e ler `errors`
 * devolve undefined, o que fazia todo 400 perder a mensagem específica.
 *
 * @param {import('zod').ZodError} error - Erro retornado por safeParse()
 * @returns {{ error: string, message: string, details: Array<{ path: string, message: string }> }}
 */
export function format_zod_error(error) {
  return {
    error: 'Validation Error',
    message: error.issues?.[0]?.message || 'Dados inválidos',
    details: error.issues?.map((e) => ({
      path: e.path.join('.'),
      message: e.message,
    })),
  };
}
