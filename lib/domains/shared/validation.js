// Utilitário de validação compartilhado entre domínios.
// Centraliza format_zod_error — antes duplicado em books e entertainment.

// Formata erro do Zod em resposta HTTP. Usa `issues` e não `errors`: o apelido
// saiu no Zod 4 e ler `errors` devolvia undefined, perdendo a mensagem específica.
export function format_zod_error(error) {
  return {
    error: 'Erro de validação',
    message: error.issues?.[0]?.message || 'Dados inválidos',
    details: error.issues?.map((e) => ({
      path: e.path.join('.'),
      message: e.message,
    })),
  };
}
