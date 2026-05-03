export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message)
    this.statusCode = statusCode
    this.code = code
    this.name = this.constructor.name
    Error.captureStackTrace(this, this.constructor)
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Recurso') {
    super(`${resource} não encontrado`, 404, 'NOT_FOUND')
  }
}

export class ValidationError extends AppError {
  constructor(message) {
    super(message, 400, 'VALIDATION_ERROR')
  }
}

export class NotionError extends AppError {
  constructor(message, originalError) {
    super(message, 500, 'NOTION_ERROR')
    this.originalError = originalError
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Autenticação falhou') {
    super(message, 401, 'AUTHENTICATION_ERROR')
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Acesso negado') {
    super(message, 403, 'FORBIDDEN')
  }
}

export function errorHandler(err, req, res, next) {
  console.error('💥 Erro capturado:', err.message)

  const statusCode = err.statusCode || err.status || 500
  
  const response = {
    error: err.name || 'Erro interno',
    message: err.message || 'Erro interno do servidor',
    code: err.code
  }

  if (process.env.NODE_ENV === 'development' && err.stack) {
    response.stack = err.stack
  }

  res.status(statusCode).json(response)
}