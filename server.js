// Entry point: middlewares globais, registro dinâmico de domínios e export do app.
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

import { get_client } from './lib/client.js';
import { get_domains_info } from './lib/domains/index.js';
import { error_handler } from './lib/errors.js';

// Inicializa aplicação Express
const app = express();

// Configurações do ambiente: porta do servidor e modo de execução
const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// Origens permitidas no CORS — domínios de produção e env var
const allowed_origins = [
  'https://book-journal-chi.vercel.app',
  'https://no-sleep-land.vercel.app',
  'https://dashboard-journal.vercel.app',
  'https://sobrevivendo-ao-mes.vercel.app',
  ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : []),
].filter(Boolean);

// Permite qualquer porta em localhost/127.0.0.1 (dev) sem listar todas
const is_local_origin = (origin) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

// Middleware CORS: valida origem da requisição, bloqueia domínios não autorizados
const cors_options = {
  origin: (origin, callback) => {
    if (!origin || is_local_origin(origin) || allowed_origins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn('⚠️ CORS bloqueado para origem:', origin);
      const err = new Error('Bloqueado pelo CORS: Domínio não autorizado');
      err.status_code = 403;
      callback(err);
    }
  },
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
  credentials: true,
  optionsSuccessStatus: 204,
};

// Middlewares globais: log de requisições, parsing JSON e dados URL-encoded
app.use(cors(cors_options));
app.use((req, res, next) => {
  console.log(`📥 ${req.method} ${req.path}`);
  next();
});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public'))); // Servir arquivos estáticos da pasta "public"

// Rota raiz: exibe status, versão e lista de domínios ativos da API
app.get('/', (req, res) => {
  const active_domains = get_domains_info()
    .filter((d) => d.active)
    .map((d) => d.name);

  res.json({
    name: 'Notion API Unificada',
    version: '1.0.0',
    status: 'online',
    active_domains,
    domains: get_domains_info(),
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
const books_domain = get_client('books');
const entertainment_domain = get_client('entertainment');

// Registra rotas do domínio books sob /api/books, se configurado no .env
if (books_domain) {
  const books_router = (await import('./lib/domains/books/routes.js')).default;
  app.use('/api/books', books_router);
  console.log('🔗 Rotas [/api/books] registradas');
}

// Registra rotas do domínio entertainment sob /api/entertainment, se configurado
if (entertainment_domain) {
  const entertainment_module = await import('./lib/domains/entertainment/routes.js');
  const entertainment_router = entertainment_module.default;
  app.use('/api/entertainment', entertainment_router);
  console.log('🔗 Rotas [/api/entertainment] registradas');
}

// Registra rotas do domínio finances sob /api/finances (raiz é página com child databases)
const finances_domain = get_client('finances');
if (finances_domain) {
  const finances_router = (await import('./lib/domains/finances/routes.js')).default;
  app.use('/api/finances', finances_router);
  console.log('🔗 Rotas [/api/finances] registradas');
}

// Registra rotas de autenticação se AUTH_ACCESS_CODE + AUTH_JWT_SECRET estiverem no .env
if (process.env.AUTH_ACCESS_CODE && process.env.AUTH_JWT_SECRET) {
  const auth_router = (await import('./lib/domains/auth/routes.js')).default;
  app.use('/api/auth', auth_router);
  console.log('🔗 Rotas [/api/auth] registradas');
}

// Middleware 404: captura rotas inexistentes e retorna lista de rotas disponíveis
app.use((req, res) => {
  console.warn('⚠️ Rota não encontrada:', req.originalUrl);
  res.status(404).json({
    error: 'Rota não encontrada',
    message: `A rota ${req.originalUrl} não existe`,
    availableRoutes: get_domains_info()
      .filter((d) => d.active)
      .map((d) => d.base_path),
  });
});

// Middleware global de erro: padroniza resposta JSON com status code e stack em dev.
// Usa o error_handler compartilhado de lib/errors.js (itens 6/9/10).
app.use(error_handler);

// Detecta ambiente Vercel para evitar listen() em serverless
const is_vercel = process.env.VERCEL === '1';

// Inicia servidor HTTP apenas em ambiente local (não Vercel, não testes)
if (NODE_ENV !== 'test' && !is_vercel) {
  app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em: http://localhost:${PORT}`);
    console.log(
      `📦 Domínios ativos: ${
        get_domains_info()
          .filter((d) => d.active)
          .map((d) => d.name)
          .join(', ') || 'nenhum'
      }`
    );
    console.log(`🌍 Ambiente: ${NODE_ENV}`);
  });
}

export default app;
