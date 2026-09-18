import dotenv from 'dotenv';
dotenv.config();

// Dependências: Express (servidor HTTP), CORS (controle de acesso cross-origin)
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

// Polyfill para __dirname no contexto ESM (ECMAScript Modules)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { getClient } from './lib/client.js';
import { getDomainsInfo } from './lib/domains/index.js';
import { errorHandler } from './lib/errors.js';

// Inicializa aplicação Express
const app = express();

// Configurações do ambiente: porta do servidor e modo de execução
const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// Origens permitidas no CORS — domínios de produção e env var
const allowedOrigins = [
  'https://book-journal-chi.vercel.app',
  'https://no-sleep-land.vercel.app',
  'https://dashboard-journal.vercel.app',
  ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : []),
].filter(Boolean);

// Permite qualquer porta em localhost/127.0.0.1 (dev) sem listar todas
const isLocalOrigin = (origin) =>
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

// Middleware CORS: valida origem da requisição, bloqueia domínios não autorizados
const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || isLocalOrigin(origin) || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn('⚠️ CORS bloqueado para origem:', origin);
      const err = new Error('Bloqueado pelo CORS: Domínio não autorizado');
      err.statusCode = 403;
      callback(err);
    }
  },
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
  credentials: true,
  optionsSuccessStatus: 204,
};

// Middlewares globais: log de requisições, parsing JSON e dados URL-encoded
app.use(cors(corsOptions));
app.use((req, res, next) => {
  console.log(`📥 ${req.method} ${req.path}`);
  next();
});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public'))); // Servir arquivos estáticos da pasta "public"

// Rota raiz: exibe status, versão e lista de domínios ativos da API
app.get('/', (req, res) => {
  const activeDomains = getDomainsInfo()
    .filter((d) => d.active)
    .map((d) => d.name);

  res.json({
    name: 'Notion API Unificada',
    version: '1.0.0',
    status: 'online',
    activeDomains,
    domains: getDomainsInfo(),
  });
});

// Health check: endpoint para monitoramento de uptime e status do servidor
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Redirecionamentos de conveniência: /books -> /api/books
app.get('/books', (req, res) => res.redirect('/api/books'));
app.get('/entertainment', (req, res) => res.redirect('/api/entertainment'));

// Obtém clientes Notion configurados para cada domínio
const booksDomain = getClient('books');
const entertainmentDomain = getClient('entertainment');

// Registra rotas do domínio books sob /api/books, se configurado no .env
if (booksDomain) {
  const booksRouter = (await import('./lib/domains/books/routes.js')).default;
  app.use('/api/books', booksRouter);
  console.log('🔗 Rotas [/api/books] registradas');
}

// Registra rotas do domínio entertainment sob /api/entertainment, se configurado
if (entertainmentDomain) {
  const entertainmentModule = await import('./lib/domains/entertainment/routes.js');
  const entertainmentRouter = entertainmentModule.default;
  app.use('/api/entertainment', entertainmentRouter);
  console.log('🔗 Rotas [/api/entertainment] registradas');
}

// Registra rotas de usuários (compartilhadas) se ao menos um domínio estiver ativo
if (booksDomain || entertainmentDomain) {
  const usersModule = await import('./lib/domains/shared/users.js');
  const usersRouter = usersModule.default.router || usersModule.default;
  app.use('/api/users', usersRouter);
  console.log('🔗 Rotas [/api/users] registradas');
}

// Registra rotas de autenticação se AUTH_ACCESS_CODE + AUTH_JWT_SECRET estiverem no .env
if (process.env.AUTH_ACCESS_CODE && process.env.AUTH_JWT_SECRET) {
  const authRouter = (await import('./lib/domains/auth/routes.js')).default;
  app.use('/api/auth', authRouter);
  console.log('🔗 Rotas [/api/auth] registradas');
}

// Middleware 404: captura rotas inexistentes e retorna lista de rotas disponíveis
app.use((req, res) => {
  console.warn('⚠️ Rota não encontrada:', req.originalUrl);
  res.status(404).json({
    error: 'Rota não encontrada',
    message: `A rota ${req.originalUrl} não existe`,
    availableRoutes: getDomainsInfo()
      .filter((d) => d.active)
      .map((d) => d.basePath),
  });
});

// Middleware global de erro: padroniza resposta JSON com status code e stack em dev.
// Usa o errorHandler compartilhado de lib/errors.js (itens 6/9/10).
app.use(errorHandler);

// Detecta ambiente Vercel para evitar listen() em serverless
const isVercel = process.env.VERCEL === '1';

// Inicia servidor HTTP apenas em ambiente local (não Vercel, não testes)
if (NODE_ENV !== 'test' && !isVercel) {
  app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em: http://localhost:${PORT}`);
    console.log(
      `📦 Domínios ativos: ${
        getDomainsInfo()
          .filter((d) => d.active)
          .map((d) => d.name)
          .join(', ') || 'nenhum'
      }`
    );
    console.log(`🌍 Ambiente: ${NODE_ENV}`);
  });
}

export default app;
