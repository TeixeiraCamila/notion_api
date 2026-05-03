import express from 'express'
import * as controller from './controller.js'

const router = express.Router()

router.get('/', controller.listEntertainment)
router.get('/all', controller.fetchAllEntertainment)
router.get('/options', controller.getOptions)
router.get('/:id', controller.getEntertainment)
router.post('/', controller.createEntertainment)
router.patch('/:id', controller.updateEntertainment)
router.delete('/:id', controller.deleteEntertainment)

export default router