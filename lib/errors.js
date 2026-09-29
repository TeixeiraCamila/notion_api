// Classe base de erro: padroniza status_code, code e captura de stack trace
export class AppError extends Error {
  constructor(message, status_code = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.status_code = status_code;
    this.code = code;
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

// Erro 404: recurso não encontrado, com nome do recurso como parâmetro
export class NotFoundError extends AppError {
  constructor(resource = 'Recurso') {
    super(`${resource} não encontrado`, 404, 'NOT_FOUND');
  }
}

// Erro 400: validação de entrada falhou, mensagem descritiva obrigatória
export class ValidationError extends AppError {
  constructor(message) {
    super(message, 400, 'VALIDATION_ERROR');
  }
}

// Erro 500: falha na API Notion, preserva erro original para debug
export class NotionError extends AppError {
  constructor(message, original_error) {
    super(message, 500, 'NOTION_ERROR');
    this.original_error = original_error;
  }
}

// Erro 401: autenticação falhou (chave de API inválida ou ausente)
export class AuthenticationError extends AppError {
  constructor(message = 'Autenticação falhou') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

// Erro 403: acesso negado, sem permissão para o recurso
export class ForbiddenError extends AppError {
  constructor(message = 'Acesso negado') {
    super(message, 403, 'FORBIDDEN');
  }
}

// Erro 429: limite de requisições do Notion atingido
export class RateLimitError extends AppError {
  constructor(message = 'Limite de requisições atingido, tente novamente') {
    super(message, 429, 'RATE_LIMITED');
  }
}

// Mapeia erro da API Notion (APIResponseError) para as classes AppError.
// Preserva code/status e dá respostas padronizadas ao cliente; caso contrário,
// embrulha em NotionError mantendo o erro original para debug.
export function map_notion_error(error, resource = 'Recurso') {
  // Erro que já é AppError veio da aplicação, não do Notion (ex: validação de
  // gênero na query). Reempacotar perderia o status_code e a mensagem em pt-BR.
  if (error instanceof AppError) return error;

  const { code, status } = error;

  if (code === 'object_not_found' || status === 404) {
    return new NotFoundError(resource);
  }
  if (code === 'unauthorized' || status === 401) {
    return new AuthenticationError();
  }
  if (code === 'restricted_resource' || status === 403) {
    return new ForbiddenError();
  }
  if (code === 'validation_error' || status === 400) {
    return new ValidationError(error.message);
  }
  if (code === 'rate_limited' || status === 429) {
    return new RateLimitError();
  }

  return new NotionError(error.message, error);
}

// Middleware Express: captura AppError e retorna resposta JSON padronizada
// eslint-disable-next-line no-unused-vars -- Express error handler requer 4 parâmetros
export function error_handler(err, req, res, next) {
  // Stack vai para o log do servidor e nunca para a resposta: no corpo ela
  // entrega ao cliente os nomes de arquivos e a árvore de diretórios do projeto.
  console.error('💥 Erro capturado:', err.stack || err.message);

  // Extrai status_code do erro ou usa 500 como fallback
  const status_code = err.status_code || err.status || 500;

  res.status(status_code).json({
    error: err.name || 'Erro interno',
    message: err.message || 'Erro interno do servidor',
    code: err.code,
  });
}
