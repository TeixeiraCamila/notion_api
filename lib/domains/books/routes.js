import express from 'express'
import * as controller from './controller.js'

const router = express.Router()

router.get('/', controller.listBooks)
router.get('/all', controller.fetchAllBooks)
router.get('/options', controller.getOptions)
router.get('/stats', controller.getBookStats)
router.get('/:id', controller.getBook)
router.post('/', controller.createBook)
router.patch('/:id', controller.updateBook)
router.delete('/:id', controller.deleteBook)

export default router