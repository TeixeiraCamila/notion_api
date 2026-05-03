import express from 'express'
import * as controller from './controller.js'

const router = express.Router()

router.get('/', controller.listBooks)
router.get('/all', controller.fetchAllBooks)
router.get('/options', controller.getOptions)
router.get('/:id', controller.getBook)
router.get('/:id/content', controller.getPageContent)
router.post('/', controller.createBook)
router.post('/:id/content', controller.appendPageContent)
router.patch('/:id', controller.updateBook)
router.patch('/:id/content', controller.updatePageContent)
router.delete('/:id', controller.deleteBook)

export default router