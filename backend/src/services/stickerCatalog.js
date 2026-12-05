/**
 * stickerCatalog.js
 * Dynamically discovers valid transparent PNG sticker assets from the project's
 * `StikersBL` directory and serves them without duplicating files.
 *
 * Security guarantees:
 * - Strictly allowlists regular .png files with valid PNG magic bytes inside `StikersBL`.
 * - Never trusts client-supplied filesystem paths or arbitrary extensions.
 * - Exposes stable, opaque identifiers served via GET /api/stickers/:id.
 */

const fs = require('fs');
const path = require('path');

const EPHEMERA_DISPLAY_NAMES = {
  beijo: 'Crimson Kiss',
  'carimbo-flor': 'Rose Wax Seal',
  carimbo: 'Heart Wax Seal',
  coracao: 'Crayon Heart',
  flor: 'Dried Rose',
  'papel-datas': 'Air Mail Slip',
  pin: 'Ruby Pushpin',
  seta: 'Stitched Arrow',
  'x-bandaid': 'Heart Bandage',
};

const STICKER_CATEGORIES = [
  { id: 'ephemera', label: 'Ephemera' },
  { id: 'alphabet', label: 'Alphabet' },
];

let cachedCatalog = null;

function resolveStickerDirectory() {
  const candidates = [
    path.resolve(__dirname, '../../../StikersBL'),
    path.resolve('/app/StikersBL'),
  ];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {
      // ignore unreadable candidate
    }
  }
  return null;
}

function readPngMetadata(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(29);
    const bytesRead = fs.readSync(fd, header, 0, 29, 0);
    if (bytesRead < 26) return null;

    // PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
    if (
      header[0] !== 0x89 ||
      header[1] !== 0x50 ||
      header[2] !== 0x4e ||
      header[3] !== 0x47 ||
      header[4] !== 0x0d ||
      header[5] !== 0x0a ||
      header[6] !== 0x1a ||
      header[7] !== 0x0a
    ) {
      return null;
    }

    const width = header.readUInt32BE(16);
    const height = header.readUInt32BE(20);
    const colorType = header[25];
    if (!width || !height) return null;

    return {
      width,
      height,
      hasAlpha: colorType === 6 || colorType === 4,
    };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

function slugifyBase(baseName) {
  return baseName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function classifySticker(filename, width, height) {
  const baseName = path.parse(filename).name.trim();
  const isSingleLetter = /^[a-zA-Z]$/.test(baseName);

  if (isSingleLetter) {
    const upper = baseName.toUpperCase();
    const lower = baseName.toLowerCase();
    return {
      id: `bl-sticker-letter-${lower}`,
      name: `Letter ${upper}`,
      category: 'alphabet',
      sortGroup: 1,
      sortKey: upper,
      defaultWidth: 96,
      defaultHeight: 96,
    };
  }

  const slug = slugifyBase(baseName) || 'sticker';
  const name =
    EPHEMERA_DISPLAY_NAMES[slug] ||
    baseName
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const aspect = height > 0 ? width / height : 1;
  const defaultWidth = aspect > 1.25 ? 168 : 112;
  const defaultHeight = Math.max(48, Math.round(defaultWidth / aspect));

  return {
    id: `bl-sticker-${slug}`,
    name,
    category: 'ephemera',
    sortGroup: 0,
    sortKey: name.toLowerCase(),
    defaultWidth,
    defaultHeight,
  };
}

function loadStickerCatalog(forceReload = false) {
  if (cachedCatalog && !forceReload) {
    return cachedCatalog;
  }

  const dir = resolveStickerDirectory();
  const byId = new Map();
  const list = [];

  if (!dir) {
    cachedCatalog = { byId, list };
    return cachedCatalog;
  }

  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    cachedCatalog = { byId, list };
    return cachedCatalog;
  }

  const items = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (ext !== '.png') continue;

    const fullPath = path.resolve(dir, entry.name);
    if (!fullPath.startsWith(dir + path.sep)) continue;

    const meta = readPngMetadata(fullPath);
    if (!meta) continue;

    const info = classifySticker(entry.name, meta.width, meta.height);
    items.push({
      ...info,
      filename: entry.name,
      filePath: fullPath,
      width: meta.width,
      height: meta.height,
      hasAlpha: meta.hasAlpha,
      contentType: 'image/png',
      url: `/api/stickers/${info.id}`,
    });
  }

  items.sort((a, b) => {
    if (a.sortGroup !== b.sortGroup) return a.sortGroup - b.sortGroup;
    return a.sortKey.localeCompare(b.sortKey);
  });

  for (const item of items) {
    let uniqueId = item.id;
    let suffix = 2;
    while (byId.has(uniqueId)) {
      uniqueId = `${item.id}-${suffix}`;
      suffix += 1;
    }
    const finalItem = {
      ...item,
      id: uniqueId,
      url: `/api/stickers/${uniqueId}`,
    };
    byId.set(uniqueId, finalItem);
    list.push(finalItem);
  }

  cachedCatalog = { byId, list };
  return cachedCatalog;
}

function listStickers() {
  const { list } = loadStickerCatalog();
  return {
    categories: STICKER_CATEGORIES,
    stickers: list.map(
      ({ id, name, category, filename, width, height, defaultWidth, defaultHeight, url }) => ({
        id,
        name,
        category,
        filename,
        width,
        height,
        defaultWidth,
        defaultHeight,
        url,
      })
    ),
  };
}

function getStickerAssetById(stickerId) {
  if (!stickerId || typeof stickerId !== 'string') return null;
  const trimmed = stickerId.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(trimmed)) return null;
  const { byId } = loadStickerCatalog();
  return byId.get(trimmed) || null;
}

module.exports = {
  STICKER_CATEGORIES,
  listStickers,
  getStickerAssetById,
};
