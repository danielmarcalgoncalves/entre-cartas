const express = require('express');
const router = express.Router();
const quickNotesController = require('../controllers/quickNotesController');
const { authMiddleware } = require('../middlewares/auth');
const { quickNotesRateLimiter } = require('../middlewares/security');

router.use(authMiddleware);

router.get('/', quickNotesController.getQuickNote);
router.put('/', quickNotesRateLimiter, quickNotesController.upsertQuickNote);
router.delete('/', quickNotesRateLimiter, quickNotesController.clearQuickNote);

module.exports = router;
