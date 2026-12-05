const express = require('express');
const fs = require('fs');
const router = express.Router();
const { listStickers, getStickerAssetById } = require('../services/stickerCatalog');

router.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(listStickers());
});

router.get('/:id', (req, res) => {
  const asset = getStickerAssetById(req.params.id);
  if (!asset || !fs.existsSync(asset.filePath)) {
    return res.status(404).json({ error: 'Sticker asset not found.' });
  }

  res.setHeader('Content-Type', asset.contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.sendFile(asset.filePath);
});

module.exports = router;
