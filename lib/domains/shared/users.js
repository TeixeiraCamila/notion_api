// Dependências: Express Router, cliente Notion compartilhado e cache global
import express from 'express';
import { getUserClient, getClient, getCache, limitedClientCall } from '../../client.js';

// Roteador Express para o domínio compartilhado de usuários
const router = express.Router();

// Determina qual domínio alimenta as consultas de usuário (books primeiro,
// entertainment como fallback) — mesma ordem do getUserClient. É usado como
// chave do bucket do rate limiter, pois a integração do Notion é por domínio.
function getUsersDomain() {
  if (getClient('books')) return 'books';
  if (getClient('entertainment')) return 'entertainment';
  return null;
}

// Rota GET /: lista usuários do workspace Notion com cache por paginação
router.get('/', async (req, res) => {
  try {
    // Usa primeiro cliente disponível (books ou entertainment) como fallback
    const notion = getUserClient();

    if (!notion) {
      return res.status(500).json({
        error: 'Nenhum cliente Notion disponível',
        message: 'Configure pelo menos um domínio (books ou entertainment) no .env',
      });
    }

    const domain = getUsersDomain();

    const { start_cursor, page_size } = req.query;
    // Cache por combinação de start_cursor + page_size
    const cacheKey = `users_list_${start_cursor || 'first'}_${page_size || 100}`;
    const cached = getCache().get(cacheKey);

    if (cached) {
      console.log('⚡ Servindo usuários via CACHE');
      return res.json(cached);
    }

    const options = { page_size: Math.min(parseInt(page_size) || 100, 100) };
    if (start_cursor) options.start_cursor = start_cursor;

    // Rate limit aplicado à listagem de usuários
    const result = await limitedClientCall(domain, () => notion.users.list(options));
    const cleanResult = JSON.parse(JSON.stringify(result));

    getCache().set(cacheKey, cleanResult);
    console.log(`✅ Retornando ${cleanResult.results?.length || 0} usuários`);
    res.json(cleanResult);
  } catch (error) {
    console.error('❌ Erro ao listar usuários:', error.message);
    res.status(500).json({ error: 'Erro ao listar usuários', message: error.message });
  }
});

// Rota GET /:id: busca usuário específico por ID no Notion
router.get('/:id', async (req, res) => {
  try {
    const notion = getUserClient();

    if (!notion) {
      return res
        .status(500)
        .json({
          error: 'Nenhum cliente Notion disponível',
          message: 'Configure pelo menos um domínio no .env',
        });
    }

    const domain = getUsersDomain();

    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'ID do usuário é obrigatório' });

    // Cache por ID de usuário individual
    const cacheKey = `user_${id}`;
    const cached = getCache().get(cacheKey);

    if (cached) {
      console.log(`⚡ Servindo usuário ${id} via CACHE`);
      return res.json(cached);
    }

    // Rate limit aplicado à busca individual de usuário
    const user = await limitedClientCall(domain, () => notion.users.retrieve({ user_id: id }));
    const cleanUser = JSON.parse(JSON.stringify(user));

    getCache().set(cacheKey, cleanUser);
    console.log(`✅ Usuário encontrado: ${cleanUser.name || cleanUser.person?.email}`);
    res.json(cleanUser);
  } catch (error) {
    console.error('❌ Erro ao buscar usuário:', error.message);
    if (error.code === 'object_not_found') {
      return res.status(404).json({ error: 'Usuário não encontrado', message: error.message });
    }
    res.status(500).json({ error: 'Erro ao buscar usuário', message: error.message });
  }
});

// Exporta roteador e basePath para registro dinâmico no servidor
export default {
  router,
  basePath: '/api/users',
};
