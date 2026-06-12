// Classe base de erro: padroniza statusCode, code e captura de stack trace
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message)
    this.statusCode = statusCode
    this.code = code
    this.name = this.constructor.name
    Error.captureStackTrace(this, this.constructor)
  }
}

// Erro 404: recurso não encontrado, com nome do recurso como parâmetro
export class NotFoundError extends AppError {
  constructor(resource = 'Recurso') {
    super(`${resource} não encontrado`, 404, 'NOT_FOUND')
  }
}

// Erro 400: validação de entrada falhou, mensagem descritiva obrigatória
export class ValidationError extends AppError {
  constructor(message) {
    super(message, 400, 'VALIDATION_ERROR')
  }
}

// Erro 500: falha na API Notion, preserva erro original para debug
export class NotionError extends AppError {
  constructor(message, originalError) {
    super(message, 500, 'NOTION_ERROR')
    this.originalError = originalError
  }
}

// Erro 401: autenticação falhou (chave de API inválida ou ausente)
export class AuthenticationError extends AppError {
  constructor(message = 'Autenticação falhou') {
    super(message, 401, 'AUTHENTICATION_ERROR')
  }
}

// Erro 403: acesso negado, sem permissão para o recurso
export class ForbiddenError extends AppError {
  constructor(message = 'Acesso negado') {
    super(message, 403, 'FORBIDDEN')
  }
}

// Middleware Express: captura AppError e retorna resposta JSON padronizada
export function errorHandler(err, req, res, next) {
  console.error('💥 Erro capturado:', err.message)

  // Extrai statusCode do erro ou usa 500 como fallback
  const statusCode = err.statusCode || err.status || 500

  const response = {
    error: err.name || 'Erro interno',
    message: err.message || 'Erro interno do servidor',
    code: err.code
  }

  // Em desenvolvimento, inclui stack trace para facilitar debug
  if (process.env.NODE_ENV === 'development' && err.stack) {
    response.stack = err.stack
  }

  res.status(statusCode).json(response)
}