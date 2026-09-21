// Dependências: Express Router, cliente Notion compartilhado e cache global
import express from 'express';
import { get_user_client, get_client, get_cache, limited_client_call } from '../../client.js';

// Roteador Express para o domínio compartilhado de usuários
const router = express.Router();

// Determina qual domínio alimenta as consultas de usuário (books primeiro,
// entertainment como fallback) — mesma ordem do get_user_client. É usado como
// chave do bucket do rate limiter, pois a integração do Notion é por domínio.
function get_users_domain() {
  if (get_client('books')) return 'books';
  if (get_client('entertainment')) return 'entertainment';
  return null;
}

// Rota GET /: lista usuários do workspace Notion com cache por paginação
router.get('/', async (req, res) => {
  try {
    // Usa primeiro cliente disponível (books ou entertainment) como fallback
    const notion = get_user_client();

    if (!notion) {
      return res.status(500).json({
        error: 'Nenhum cliente Notion disponível',
        message: 'Configure pelo menos um domínio (books ou entertainment) no .env',
      });
    }

    const domain = get_users_domain();

    const { start_cursor, page_size } = req.query;
    // Cache por combinação de start_cursor + page_size
    const cache_key = `users_list_${start_cursor || 'first'}_${page_size || 100}`;
    const cached = get_cache().get(cache_key);

    if (cached) {
      console.log('⚡ Servindo usuários via CACHE');
      return res.json(cached);
    }

    const options = { page_size: Math.min(parseInt(page_size) || 100, 100) };
    if (start_cursor) options.start_cursor = start_cursor;

    // Rate limit aplicado à listagem de usuários
    const result = await limited_client_call(domain, () => notion.users.list(options));
    const clean_result = JSON.parse(JSON.stringify(result));

    get_cache().set(cache_key, clean_result);
    console.log(`✅ Retornando ${clean_result.results?.length || 0} usuários`);
    res.json(clean_result);
  } catch (error) {
    console.error('❌ Erro ao listar usuários:', error.message);
    res.status(500).json({ error: 'Erro ao listar usuários', message: error.message });
  }
});

// Rota GET /:id: busca usuário específico por ID no Notion
router.get('/:id', async (req, res) => {
  try {
    const notion = get_user_client();

    if (!notion) {
      return res.status(500).json({
        error: 'Nenhum cliente Notion disponível',
        message: 'Configure pelo menos um domínio no .env',
      });
    }

    const domain = get_users_domain();

    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'ID do usuário é obrigatório' });

    // Cache por ID de usuário individual
    const cache_key = `user_${id}`;
    const cached = get_cache().get(cache_key);

    if (cached) {
      console.log(`⚡ Servindo usuário ${id} via CACHE`);
      return res.json(cached);
    }

    // Rate limit aplicado à busca individual de usuário
    const user = await limited_client_call(domain, () => notion.users.retrieve({ user_id: id }));
    const clean_user = JSON.parse(JSON.stringify(user));

    get_cache().set(cache_key, clean_user);
    console.log(`✅ Usuário encontrado: ${clean_user.name || clean_user.person?.email}`);
    res.json(clean_user);
  } catch (error) {
    console.error('❌ Erro ao buscar usuário:', error.message);
    if (error.code === 'object_not_found') {
      return res.status(404).json({ error: 'Usuário não encontrado', message: error.message });
    }
    res.status(500).json({ error: 'Erro ao buscar usuário', message: error.message });
  }
});

// Exporta roteador e base_path para registro dinâmico no servidor
export default {
  router,
  base_path: '/api/users',
};
