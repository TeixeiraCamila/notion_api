import dotenv from 'dotenv'
dotenv.config()

import express from 'express'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'
import multer from 'multer'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

import { getClient, getUserClient, getCache, clearCache } from './lib/client.js'
import { getDomainsInfo } from './lib/domains/index.js'

const app = express()

const PORT = process.env.PORT || 3000
const NODE_ENV = process.env.NODE_ENV || 'development'

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  'https://book-journal-chi.vercel.app',
  'https://no-sleep-land.vercel.app',
  process.env.FRONTEND_URL,
].filter(Boolean)

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
    } else {
      console.warn('⚠️ CORS bloqueado para origem:', origin)
      callback(new Error('Bloqueado pelo CORS: Domínio não autorizado'))
    }
  },
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
  credentials: true,
  optionsSuccessStatus: 204,
}

app.use(cors(corsOptions))
app.use((req, res, next) => {
  console.log(`📥 ${req.method} ${req.path}`)
  next()
})
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))
app.use(express.static(__dirname))

// Multer config for uploads
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Tipo de arquivo não permitido'));
    }
  }
});

// Upload endpoint - returns base64 data URL
app.post('/api/upload', upload.single('cover'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado' });
    }
    const { buffer, mimetype } = req.file;
    const base64 = `data:${mimetype};base64,${buffer.toString('base64')}`;
    res.json({ success: true, url: base64, filename: req.file.originalname });
  } catch (error) {
    console.error('Erro no upload:', error);
    res.status(500).json({ error: 'Erro ao processar upload', message: error.message });
  }
});

app.get('/', (req, res) => {
  const activeDomains = getDomainsInfo()
    .filter(d => d.active)
    .map(d => d.name)

  res.json({
    name: 'Notion API Unificada',
    version: '1.0.0',
    status: 'online',
    activeDomains,
    domains: getDomainsInfo()
  })
})

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  })
})

app.get('/books', (req, res) => res.redirect('/api/books'))
app.get('/entertainment', (req, res) => res.redirect('/api/entertainment'))

// Registrar domínios
const booksDomain = getClient('books')
const entertainmentDomain = getClient('entertainment')

if (booksDomain) {
  const booksRouter = (await import('./lib/domains/books/routes.js')).default
  app.use('/api/books', booksRouter)
  console.log('🔗 Rotas [/api/books] registradas')
}

if (entertainmentDomain) {
  const entertainmentModule = await import('./lib/domains/entertainment/routes.js')
  const entertainmentRouter = entertainmentModule.default
  console.log('📋 Router type:', typeof entertainmentRouter, entertainmentRouter)
  app.use('/api/entertainment', entertainmentRouter)
  console.log('🔗 Rotas [/api/entertainment] registradas')
}

if (booksDomain || entertainmentDomain) {
  const usersModule = await import('./lib/domains/shared/users.js')
  const usersRouter = usersModule.default.router || usersModule.default
  app.use('/api/users', usersRouter)
  console.log('🔗 Rotas [/api/users] registradas')
}

app.use((req, res) => {
  console.warn('⚠️ Rota não encontrada:', req.originalUrl)
  res.status(404).json({
    error: 'Rota não encontrada',
    message: `A rota ${req.originalUrl} não existe`,
    availableRoutes: getDomainsInfo().filter(d => d.active).map(d => d.basePath)
  })
})

app.use((err, req, res, next) => {
  console.error('💥 Erro capturado:', err.message)
  const statusCode = err.statusCode || err.status || 500
  const response = {
    error: err.name || 'Erro interno',
    message: err.message || 'Erro interno do servidor',
    code: err.code
  }
  if (NODE_ENV === 'development' && err.stack) {
    response.stack = err.stack
  }
  res.status(statusCode).json(response)
})

const isVercel = process.env.VERCEL === '1'

if (NODE_ENV !== 'test' && !isVercel) {
  app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em: http://localhost:${PORT}`)
    console.log(`📦 Domínios ativos: ${getDomainsInfo().filter(d => d.active).map(d => d.name).join(', ') || 'nenhum'}`)
    console.log(`🌍 Ambiente: ${NODE_ENV}`)
  })
}

export default app