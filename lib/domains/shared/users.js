import express from 'express'
import { getUserClient, getCache } from '../../client.js'

const router = express.Router()

router.get('/', async (req, res) => {
  try {
    const notion = getUserClient()

    if (!notion) {
      return res.status(500).json({
        error: 'Nenhum cliente Notion disponível',
        message: 'Configure pelo menos um domínio (books ou entertainment) no .env'
      })
    }

    const { start_cursor, page_size } = req.query
    const cacheKey = `users_list_${start_cursor || 'first'}_${page_size || 100}`
    const cached = getCache().get(cacheKey)

    if (cached) {
      console.log('⚡ Servindo usuários via CACHE')
      return res.json(cached)
    }

    const options = { page_size: Math.min(parseInt(page_size) || 100, 100) }
    if (start_cursor) options.start_cursor = start_cursor

    const result = await notion.users.list(options)
    const cleanResult = JSON.parse(JSON.stringify(result))

    getCache().set(cacheKey, cleanResult)
    console.log(`✅ Retornando ${cleanResult.results?.length || 0} usuários`)
    res.json(cleanResult)
  } catch (error) {
    console.error('❌ Erro ao listar usuários:', error.message)
    res.status(500).json({ error: 'Erro ao listar usuários', message: error.message })
  }
})

router.get('/all', async (req, res) => {
  try {
    const notion = getUserClient()

    if (!notion) {
      return res.status(500).json({
        error: 'Nenhum cliente Notion disponível',
        message: 'Configure pelo menos um domínio (books ou entertainment) no .env'
      })
    }

    const cacheKey = 'users_all'
    const cached = getCache().get(cacheKey)

    if (cached) {
      console.log('⚡ Servindo todos os usuários via CACHE')
      return res.json(cached)
    }

    const result = await notion.users.list({ page_size: 100 })
    const cleanResult = JSON.parse(JSON.stringify(result))

    getCache().set(cacheKey, cleanResult)
    console.log(`✅ Retornando ${cleanResult.results?.length || 0} usuários`)
    res.json(cleanResult)
  } catch (error) {
    console.error('❌ Erro ao listar usuários:', error.message)
    res.status(500).json({ error: 'Erro ao listar usuários', message: error.message })
  }
})

router.get('/:id', async (req, res) => {
  try {
    const notion = getUserClient()

    if (!notion) {
      return res.status(500).json({ error: 'Nenhum cliente Notion disponível', message: 'Configure pelo menos um domínio no .env' })
    }

    const { id } = req.params
    if (!id) return res.status(400).json({ error: 'ID do usuário é obrigatório' })

    const cacheKey = `user_${id}`
    const cached = getCache().get(cacheKey)

    if (cached) {
      console.log(`⚡ Servindo usuário ${id} via CACHE`)
      return res.json(cached)
    }

    const user = await notion.users.retrieve({ user_id: id })
    const cleanUser = JSON.parse(JSON.stringify(user))

    getCache().set(cacheKey, cleanUser)
    console.log(`✅ Usuário encontrado: ${cleanUser.name || cleanUser.person?.email}`)
    res.json(cleanUser)
  } catch (error) {
    console.error('❌ Erro ao buscar usuário:', error.message)
    if (error.code === 'object_not_found') {
      return res.status(404).json({ error: 'Usuário não encontrado', message: error.message })
    }
    res.status(500).json({ error: 'Erro ao buscar usuário', message: error.message })
  }
})

export default {
  router,
  basePath: '/api/users'
}