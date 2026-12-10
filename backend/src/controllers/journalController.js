/**
 * journalController.js
 * Manages authenticated personal journals (cadernos + pages JSON) and
 * journal photograph uploads (MinIO) in MariaDB.
 *
 * Security & Isolation:
 *   All queries strictly filter by req.usuarioId injected from authMiddleware.
 */

const { pool } = require('../config/database');
const { sendLog } = require('../services/logClient');
const { buildPlanLimitError } = require('../utils/quotaErrors');
const { evaluateUserEntitlement } = require('../utils/entitlement');
const {
  uploadJournalMedia,
  getJournalMediaStream,
  deleteJournalMedia,
  listUserJournalMedia,
} = require('../services/minioClient');

const MAX_CONCURRENT_JOURNAL_UPLOADS = 4;
const MAX_CONCURRENT_UPLOADS_PER_USER = 1;
const MAX_JOURNAL_MEDIA_FREE = 30;
const MAX_JOURNAL_MEDIA_PRO = 150;
const MAX_COVER_ELEMENTS = 40;
const ALLOWED_COVER_COLORS = new Set(['marrom', 'verde', 'vinho', 'preto']);
const ALLOWED_COVER_STYLES = new Set(['polaroid', 'washi', 'vintage', 'plain']);
const ALLOWED_COVER_FILTERS = new Set(['none', 'sepia', 'grayscale', 'warm', 'faded']);
const ALLOWED_COVER_ALIGNS = new Set(['left', 'center', 'right']);
const ALLOWED_COVER_FONTS = new Set(['caveat', 'garamond', 'cormorant', 'typewriter', 'literary']);
let activeJournalUploads = 0;
const activeUserJournalUploads = new Map();

function clampNumber(val, min, max, fallback = min) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function isDisallowedUri(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:')
  );
}

function isSafeCoverImageUrlForUser(url, usuarioId) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || isDisallowedUri(trimmed)) return false;
  if (trimmed.startsWith('/api/journal/media/')) {
    return trimmed.startsWith(`/api/journal/media/${Number(usuarioId)}/`);
  }
  if (trimmed.startsWith('/api/stickers/')) return true;
  if (trimmed.startsWith('/images/')) return true;
  if (trimmed.startsWith('https://')) return true;
  return false;
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const MAX_PORTRAIT_ROTATION_DEG = 16;

function isFiniteNumber(val) {
  return typeof val === 'number' && Number.isFinite(val);
}

function hashSeedToUnit(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

function normalizePortraitRotation(rawRotation, clientId = '') {
  const bounded = clampNumber(rawRotation, -180, 180, 0);
  if (Math.abs(bounded) <= MAX_PORTRAIT_ROTATION_DEG) {
    return Math.round(bounded * 100) / 100;
  }
  const sign = bounded >= 0 ? 1 : -1;
  const unit = hashSeedToUnit(`${String(clientId || '')}:${Math.round(bounded)}`);
  return Math.round(sign * (5.5 + unit * 10) * 100) / 100;
}

function validateAndNormalizeCollectionLayout(rawLayout, clientId = '') {
  if (rawLayout === null) {
    return { ok: true, value: null };
  }
  if (!rawLayout || typeof rawLayout !== 'object' || Array.isArray(rawLayout)) {
    return { ok: false, status: 400, error: 'Collection layout must be a JSON object.' };
  }

  if (
    !isFiniteNumber(rawLayout.x) ||
    !isFiniteNumber(rawLayout.y) ||
    !isFiniteNumber(rawLayout.rotation) ||
    !isFiniteNumber(rawLayout.scale) ||
    !isFiniteNumber(rawLayout.zIndex)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Collection layout coordinates (x, y, rotation, scale, zIndex) must be finite numbers.',
    };
  }

  const resolvedId =
    typeof rawLayout.journalId === 'string' && rawLayout.journalId.trim()
      ? rawLayout.journalId.trim().slice(0, 120)
      : String(clientId || '').trim().slice(0, 120);

  const x = Math.round(clampNumber(rawLayout.x, 0.04, 0.96, 0.5) * 10000) / 10000;
  const y = Math.round(clampNumber(rawLayout.y, 0.04, 25, 0.5) * 10000) / 10000;
  const rotation = normalizePortraitRotation(rawLayout.rotation, resolvedId);
  const scale = Math.round(clampNumber(rawLayout.scale, 0.85, 1.15, 1) * 1000) / 1000;
  const zIndex = Math.round(clampNumber(rawLayout.zIndex, 1, 500, 1));
  const orientation = 'vertical';

  return {
    ok: true,
    value: {
      ...(resolvedId ? { journalId: resolvedId } : {}),
      x,
      y,
      rotation,
      orientation,
      scale,
      zIndex,
    },
  };
}

function extractCoverObjectKeys(capa, usuarioId) {
  const keys = new Set();
  const prefix = `journal/${Number(usuarioId)}/`;
  if (!capa || typeof capa !== 'object' || !Array.isArray(capa.elements)) return keys;
  for (const el of capa.elements) {
    if (
      el &&
      el.kind === 'image' &&
      typeof el.objectKey === 'string' &&
      el.objectKey.startsWith(prefix)
    ) {
      keys.add(el.objectKey);
    }
  }
  return keys;
}

function validateAndNormalizeCoverPayload(rawCapa, fallbackCorCapa, usuarioId) {
  if (rawCapa === null) {
    return { ok: true, value: null };
  }
  if (!rawCapa || typeof rawCapa !== 'object' || Array.isArray(rawCapa)) {
    return { ok: false, status: 400, error: 'Cover configuration must be a JSON object.' };
  }

  const fallbackColor = ALLOWED_COVER_COLORS.has(String(fallbackCorCapa || '').toLowerCase())
    ? String(fallbackCorCapa).toLowerCase()
    : 'marrom';
  const rawBg = String(rawCapa.backgroundColorId || fallbackColor).toLowerCase().trim();
  const backgroundColorId = ALLOWED_COVER_COLORS.has(rawBg) ? rawBg : fallbackColor;

  if (!Array.isArray(rawCapa.elements)) {
    return { ok: false, status: 400, error: 'Cover elements must be an array.' };
  }
  if (rawCapa.elements.length > MAX_COVER_ELEMENTS) {
    return {
      ok: false,
      status: 400,
      error: `A journal cover supports at most ${MAX_COVER_ELEMENTS} elements.`,
    };
  }

  const userMediaPrefix = `journal/${Number(usuarioId)}/`;
  const normalizedElements = [];

  for (let i = 0; i < rawCapa.elements.length; i += 1) {
    const item = rawCapa.elements[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, status: 400, error: 'Each cover element must be an object.' };
    }

    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 80)
        : `cover-el-${i + 1}`;
    const zIndex = Math.round(clampNumber(item.zIndex, 1, 999, i + 1));
    const rotation = Math.round(clampNumber(item.rotation, -360, 360, 0));

    if (item.kind === 'image') {
      const url = typeof item.url === 'string' ? item.url.trim() : '';
      const objectKey = typeof item.objectKey === 'string' ? item.objectKey.trim() : '';

      if (isDisallowedUri(url) || isDisallowedUri(objectKey)) {
        return {
          ok: false,
          status: 400,
          error: 'Cover images must be uploaded via media storage. Inline Base64 images are not allowed.',
        };
      }
      if (!isSafeCoverImageUrlForUser(url, usuarioId)) {
        return {
          ok: false,
          status: 400,
          error: 'Cover image source is invalid or belongs to another account.',
        };
      }
      if (
        objectKey &&
        !objectKey.startsWith('curated:') &&
        !objectKey.startsWith('sticker:') &&
        !objectKey.startsWith(userMediaPrefix)
      ) {
        return {
          ok: false,
          status: 400,
          error: 'Cover photograph reference does not belong to this account.',
        };
      }

      const style = ALLOWED_COVER_STYLES.has(item.style) ? item.style : 'plain';
      const filter = ALLOWED_COVER_FILTERS.has(item.filter) ? item.filter : 'none';
      const borderlessContour = item.borderlessContour === 'paper' ? 'paper' : 'none';
      const caption = typeof item.caption === 'string' ? item.caption.slice(0, 120) : '';

      normalizedElements.push({
        id,
        kind: 'image',
        objectKey: objectKey.slice(0, 260),
        url: url.slice(0, 500),
        x: Math.round(clampNumber(item.x, -420, 840, 60)),
        y: Math.round(clampNumber(item.y, -594, 1188, 80)),
        width: Math.round(clampNumber(item.width, 24, 900, 160)),
        height: Math.round(clampNumber(item.height, 24, 1200, 140)),
        rotation,
        zIndex,
        style,
        borderlessContour,
        filter,
        caption,
      });
      continue;
    }

    if (item.kind === 'text') {
      const rawText = typeof item.text === 'string' ? item.text : '';
      const rawColor = typeof item.color === 'string' ? item.color.trim() : '#ead0a1';
      const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : '#ead0a1';
      const fontFamilyId = ALLOWED_COVER_FONTS.has(item.fontFamilyId)
        ? item.fontFamilyId
        : 'cormorant';
      const align = ALLOWED_COVER_ALIGNS.has(item.align) ? item.align : 'center';
      const weightNum = Number(item.fontWeight);
      const fontWeight = weightNum === 700 ? 700 : weightNum === 600 ? 600 : 400;

      normalizedElements.push({
        id,
        kind: 'text',
        text: rawText.slice(0, 1000),
        x: Math.round(clampNumber(item.x, -420, 840, 72)),
        y: Math.round(clampNumber(item.y, -594, 1188, 140)),
        width: Math.round(clampNumber(item.width, 40, 900, 240)),
        height: Math.round(clampNumber(item.height, 24, 900, 68)),
        rotation,
        zIndex,
        fontFamilyId,
        fontSize: Math.round(clampNumber(item.fontSize, 10, 140, 28)),
        color: safeColor,
        align,
        fontWeight,
        italic: Boolean(item.italic),
      });
      continue;
    }

    return { ok: false, status: 400, error: 'Unsupported cover element type.' };
  }

  normalizedElements.sort((a, b) => a.zIndex - b.zIndex);
  const reindexed = normalizedElements.map((el, idx) => ({ ...el, zIndex: idx + 1 }));

  return {
    ok: true,
    value: {
      version: 1,
      backgroundColorId,
      elements: reindexed,
    },
  };
}

function hasValidImageMagicBytes(buffer, mimetype) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mimetype === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimetype === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimetype === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function extractAttachmentObjectKeys(paginas, usuarioId) {
  const keys = new Set();
  const prefix = `journal/${Number(usuarioId)}/`;
  if (!Array.isArray(paginas)) return keys;
  for (const page of paginas) {
    if (!page || !Array.isArray(page.attachments)) continue;
    for (const att of page.attachments) {
      if (att && typeof att.objectKey === 'string' && att.objectKey.startsWith(prefix)) {
        keys.add(att.objectKey);
      }
    }
  }
  return keys;
}

function containsDisallowedBase64Media(paginas) {
  if (!Array.isArray(paginas)) return false;
  for (const page of paginas) {
    if (!page || !Array.isArray(page.attachments)) continue;
    for (const att of page.attachments) {
      if (!att) continue;
      if (typeof att.url === 'string' && att.url.trim().toLowerCase().startsWith('data:')) {
        return true;
      }
      if (typeof att.objectKey === 'string' && att.objectKey.trim().toLowerCase().startsWith('data:')) {
        return true;
      }
    }
  }
  return false;
}

async function cleanupUnusedJournalMedia(usuarioId, candidateKeys) {
  if (!candidateKeys || candidateKeys.size === 0) return;
  try {
    const [rows] = await pool.query(
      'SELECT paginas_json, capa_json FROM cadernos WHERE usuario_id = ?',
      [usuarioId]
    );
    const stillReferenced = new Set();
    for (const row of rows) {
      const parsedPages = parseJsonSafe(row.paginas_json, []);
      for (const k of extractAttachmentObjectKeys(parsedPages, usuarioId)) {
        stillReferenced.add(k);
      }
      const parsedCover = parseJsonSafe(row.capa_json, null);
      for (const k of extractCoverObjectKeys(parsedCover, usuarioId)) {
        stillReferenced.add(k);
      }
    }
    for (const key of candidateKeys) {
      if (!stillReferenced.has(key)) {
        await deleteJournalMedia(key);
      }
    }
  } catch (err) {
    console.warn('[journalController] Media cleanup deferred:', err.message);
  }
}

// =========================================================================
// 1. LIST USER NOTEBOOKS (GET /api/journal/notebooks)
// =========================================================================
async function listNotebooks(req, res) {
  try {
    const usuarioId = req.usuarioId;
    const isShelfView = String(req.query?.view || '').toLowerCase() === 'shelf';

    if (isShelfView) {
      const [rows] = await pool.query(
        `SELECT id, client_id, nome, cor_capa, capa_json, collection_layout_json,
                JSON_LENGTH(IF(JSON_VALID(paginas_json), paginas_json, '[]')) AS page_count,
                criado_em, atualizado_em
         FROM cadernos
         WHERE usuario_id = ?
         ORDER BY criado_em ASC`,
        [usuarioId]
      );

      const notebooks = rows.map((r) => {
        const parsedCoverRaw = parseJsonSafe(r.capa_json, null);
        let capa = null;
        if (parsedCoverRaw) {
          const checked = validateAndNormalizeCoverPayload(parsedCoverRaw, r.cor_capa || 'marrom', usuarioId);
          if (checked.ok) {
            capa = checked.value;
          }
        }

        const parsedLayoutRaw = parseJsonSafe(r.collection_layout_json, null);
        let collectionLayout = null;
        if (parsedLayoutRaw) {
          const checkedLayout = validateAndNormalizeCollectionLayout(parsedLayoutRaw, r.client_id);
          if (checkedLayout.ok) {
            collectionLayout = checkedLayout.value;
          }
        }

        return {
          id: r.client_id,
          remote_db_id: r.id,
          nome: r.nome,
          corCapa: r.cor_capa || 'marrom',
          capa,
          collectionLayout,
          pageCount: Math.max(0, Number(r.page_count) || 0),
          criadoEm: r.criado_em ? new Date(r.criado_em).toISOString() : undefined,
          atualizadoEm: r.atualizado_em ? new Date(r.atualizado_em).toISOString() : undefined,
          ownerId: usuarioId,
        };
      });

      return res.json({ notebooks });
    }

    const [rows] = await pool.query(
      `SELECT id, client_id, nome, cor_capa, paginas_json, capa_json, collection_layout_json, criado_em, atualizado_em
       FROM cadernos
       WHERE usuario_id = ?
       ORDER BY criado_em ASC`,
      [usuarioId]
    );

    const notebooks = rows.map((r) => {
      let paginas = [];
      const parsedPages = parseJsonSafe(r.paginas_json, []);
      if (Array.isArray(parsedPages)) paginas = parsedPages;

      const parsedCoverRaw = parseJsonSafe(r.capa_json, null);
      let capa = null;
      if (parsedCoverRaw) {
        const checked = validateAndNormalizeCoverPayload(parsedCoverRaw, r.cor_capa || 'marrom', usuarioId);
        if (checked.ok) {
          capa = checked.value;
        }
      }

      const parsedLayoutRaw = parseJsonSafe(r.collection_layout_json, null);
      let collectionLayout = null;
      if (parsedLayoutRaw) {
        const checkedLayout = validateAndNormalizeCollectionLayout(parsedLayoutRaw, r.client_id);
        if (checkedLayout.ok) {
          collectionLayout = checkedLayout.value;
        }
      }

      return {
        id: r.client_id,
        remote_db_id: r.id,
        nome: r.nome,
        corCapa: r.cor_capa || 'marrom',
        paginas,
        capa,
        collectionLayout,
        pageCount: paginas.length,
        criadoEm: r.criado_em ? new Date(r.criado_em).toISOString() : undefined,
        atualizadoEm: r.atualizado_em ? new Date(r.atualizado_em).toISOString() : undefined,
        ownerId: usuarioId,
      };
    });

    return res.json({ notebooks });
  } catch (err) {
    console.error('[journalController] listNotebooks error:', err.message);
    return res.status(500).json({ error: 'Unable to retrieve your journals from the archive.' });
  }
}

// =========================================================================
// 2. UPSERT USER NOTEBOOK (PUT /api/journal/notebooks/:clientId)
// =========================================================================
async function upsertNotebook(req, res) {
  try {
    const usuarioId = req.usuarioId;
    const papelUsuario = req.usuarioPapel || 'usuario';
    const clientId = String(req.params.clientId || '').trim().slice(0, 120);
    const body = req.body || {};
    const { nome, corCapa = 'marrom', paginas = [] } = body;
    const hasCapa = Object.prototype.hasOwnProperty.call(body, 'capa');

    if (!clientId) {
      return res.status(400).json({ error: 'Journal identifier is required.' });
    }
    if (!nome || !String(nome).trim()) {
      return res.status(400).json({ error: 'Journal title is required.' });
    }

    const safePages = Array.isArray(paginas) ? paginas : [];
    if (containsDisallowedBase64Media(safePages)) {
      return res.status(400).json({ error: 'Embedded Base64 image data is not permitted in journal pages.' });
    }

    let normalizedCapa = null;
    if (hasCapa) {
      const coverCheck = validateAndNormalizeCoverPayload(body.capa, corCapa, usuarioId);
      if (!coverCheck.ok) {
        return res.status(coverCheck.status || 400).json({ error: coverCheck.error });
      }
      normalizedCapa = coverCheck.value;
    }

    const effectiveColor = normalizedCapa?.backgroundColorId
      ? normalizedCapa.backgroundColorId
      : String(corCapa || 'marrom').slice(0, 30);

    const pagesJson = JSON.stringify(safePages);
    let removedKeys = new Set();

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [userRows] = await conn.query('SELECT id, papel FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
      const papelEfetivo = (userRows[0] && userRows[0].papel) || papelUsuario;

      const [existing] = await conn.query(
        'SELECT id, paginas_json, capa_json FROM cadernos WHERE usuario_id = ? AND client_id = ? FOR UPDATE',
        [usuarioId, clientId]
      );

      let persistedCapa = normalizedCapa;

      if (existing.length === 0) {
        const entitlement = await evaluateUserEntitlement(conn, usuarioId);
        const isPro = entitlement ? entitlement.isPro : (papelEfetivo === 'premium' || papelEfetivo === 'admin');
        const limit = isPro ? 10 : 3;
        const [countRows] = await conn.query(
          'SELECT COUNT(*) as total FROM cadernos WHERE usuario_id = ?',
          [usuarioId]
        );
        const total = countRows[0] ? Number(countRows[0].total) : 0;
        if (total >= limit) {
          await conn.rollback();
          sendLog('BLOQUEIO_LIMITE_CADERNOS_403', req, {
            usuario_id: usuarioId,
            total,
            limite: limit,
            papel: entitlement?.papel || papelEfetivo,
          });
          return res.status(403).json(
            buildPlanLimitError({
              feature: 'journals',
              resourceLabel: 'writing journals',
              currentUsage: total,
              freePlanLimit: 3,
              proPlanLimit: 10,
              isPremium: isPro,
            })
          );
        }

        const capaJsonToInsert = hasCapa && normalizedCapa ? JSON.stringify(normalizedCapa) : null;
        await conn.query(
          `INSERT INTO cadernos (client_id, usuario_id, nome, cor_capa, paginas_json, capa_json)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [clientId, usuarioId, String(nome).trim().slice(0, 120), effectiveColor, pagesJson, capaJsonToInsert]
        );
      } else {
        const prevPages = parseJsonSafe(existing[0].paginas_json, []);
        const prevCapa = parseJsonSafe(existing[0].capa_json, null);
        if (!hasCapa) {
          persistedCapa = prevCapa;
        }

        const prevKeys = new Set([
          ...extractAttachmentObjectKeys(prevPages, usuarioId),
          ...extractCoverObjectKeys(prevCapa, usuarioId),
        ]);
        const nextKeys = new Set([
          ...extractAttachmentObjectKeys(safePages, usuarioId),
          ...extractCoverObjectKeys(persistedCapa, usuarioId),
        ]);
        for (const k of prevKeys) {
          if (!nextKeys.has(k)) removedKeys.add(k);
        }

        if (hasCapa) {
          const capaJsonToUpdate = normalizedCapa ? JSON.stringify(normalizedCapa) : null;
          await conn.query(
            `UPDATE cadernos
             SET nome = ?, cor_capa = ?, paginas_json = ?, capa_json = ?
             WHERE usuario_id = ? AND client_id = ?`,
            [String(nome).trim().slice(0, 120), effectiveColor, pagesJson, capaJsonToUpdate, usuarioId, clientId]
          );
        } else {
          await conn.query(
            `UPDATE cadernos
             SET nome = ?, cor_capa = ?, paginas_json = ?
             WHERE usuario_id = ? AND client_id = ?`,
            [String(nome).trim().slice(0, 120), effectiveColor, pagesJson, usuarioId, clientId]
          );
        }
      }

      await conn.commit();
      if (removedKeys.size > 0) {
        await cleanupUnusedJournalMedia(usuarioId, removedKeys);
      }
      return res.json({ message: 'Journal saved.', id: clientId, capa: persistedCapa || null });
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[journalController] upsertNotebook error:', err.message);
    return res.status(500).json({ error: 'Failed to save journal to database.' });
  }
}

// =========================================================================
// 2b. UPDATE NOTEBOOK COVER ONLY (PUT /api/journal/notebooks/:clientId/cover)
// =========================================================================
async function updateNotebookCover(req, res) {
  try {
    const usuarioId = req.usuarioId;
    if (!usuarioId) {
      return res.status(401).json({ error: 'Authentication required to update journal cover.' });
    }
    const clientId = String(req.params.clientId || '').trim().slice(0, 120);
    if (!clientId) {
      return res.status(400).json({ error: 'Journal identifier is required.' });
    }

    const body = req.body || {};
    const rawCapa = Object.prototype.hasOwnProperty.call(body, 'capa') ? body.capa : body;
    let removedKeys = new Set();

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [existing] = await conn.query(
        'SELECT id, cor_capa, capa_json FROM cadernos WHERE usuario_id = ? AND client_id = ? FOR UPDATE',
        [usuarioId, clientId]
      );
      if (existing.length === 0) {
        await conn.rollback();
        return res.status(404).json({ error: 'Journal not found for this account.' });
      }

      const row = existing[0];
      const coverCheck = validateAndNormalizeCoverPayload(rawCapa, row.cor_capa || 'marrom', usuarioId);
      if (!coverCheck.ok) {
        await conn.rollback();
        return res.status(coverCheck.status || 400).json({ error: coverCheck.error });
      }

      const normalizedCapa = coverCheck.value;
      const nextColor = normalizedCapa?.backgroundColorId
        ? normalizedCapa.backgroundColorId
        : (row.cor_capa || 'marrom');
      const nextCapaJson = normalizedCapa ? JSON.stringify(normalizedCapa) : null;

      const prevCapa = parseJsonSafe(row.capa_json, null);
      const prevKeys = extractCoverObjectKeys(prevCapa, usuarioId);
      const nextKeys = extractCoverObjectKeys(normalizedCapa, usuarioId);
      for (const k of prevKeys) {
        if (!nextKeys.has(k)) removedKeys.add(k);
      }

      await conn.query(
        `UPDATE cadernos
         SET cor_capa = ?, capa_json = ?
         WHERE usuario_id = ? AND client_id = ?`,
        [nextColor, nextCapaJson, usuarioId, clientId]
      );

      await conn.commit();
      if (removedKeys.size > 0) {
        await cleanupUnusedJournalMedia(usuarioId, removedKeys);
      }

      sendLog('JOURNAL_COVER_UPDATED', req, {
        usuario_id: usuarioId,
        client_id: clientId,
        elements_count: normalizedCapa?.elements?.length || 0,
      });

      return res.json({
        message: 'Journal cover saved.',
        id: clientId,
        corCapa: nextColor,
        capa: normalizedCapa,
        atualizadoEm: new Date().toISOString(),
      });
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[journalController] updateNotebookCover error:', err.message);
    return res.status(500).json({ error: 'Failed to save journal cover.' });
  }
}

// =========================================================================
// 2c. RENAME NOTEBOOK TITLE ONLY (PUT /api/journal/notebooks/:clientId/title)
// =========================================================================
async function renameNotebookTitle(req, res) {
  try {
    const usuarioId = req.usuarioId;
    if (!usuarioId) {
      return res.status(401).json({ error: 'Authentication required to rename a journal.' });
    }
    const clientId = String(req.params.clientId || '').trim().slice(0, 120);
    if (!clientId) {
      return res.status(400).json({ error: 'Journal identifier is required.' });
    }
    const rawName = String(req.body?.nome || '').trim().slice(0, 120);
    if (!rawName) {
      return res.status(400).json({ error: 'Notebook name is required.' });
    }

    const [result] = await pool.query(
      `UPDATE cadernos
       SET nome = ?
       WHERE usuario_id = ? AND client_id = ?`,
      [rawName, usuarioId, clientId]
    );

    if (!result || result.affectedRows === 0) {
      return res.status(404).json({ error: 'Journal not found for this account.' });
    }

    sendLog('CADERNO_RENOMEADO', req, { usuario_id: usuarioId, client_id: clientId });
    return res.json({
      message: 'Journal renamed.',
      id: clientId,
      nome: rawName,
      atualizadoEm: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[journalController] renameNotebookTitle error:', err.message);
    return res.status(500).json({ error: 'Failed to rename journal.' });
  }
}

// =========================================================================
// 3. DELETE USER NOTEBOOK (DELETE /api/journal/notebooks/:clientId)
// =========================================================================
async function deleteNotebook(req, res) {
  try {
    const usuarioId = req.usuarioId;
    const clientId = String(req.params.clientId || '').trim();

    const [rows] = await pool.query(
      'SELECT paginas_json, capa_json FROM cadernos WHERE usuario_id = ? AND client_id = ? LIMIT 1',
      [usuarioId, clientId]
    );

    const [result] = await pool.query(
      'DELETE FROM cadernos WHERE usuario_id = ? AND client_id = ?',
      [usuarioId, clientId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Journal not found for this account.' });
    }

    if (rows[0]) {
      const parsedPages = parseJsonSafe(rows[0].paginas_json, []);
      const parsedCover = parseJsonSafe(rows[0].capa_json, null);
      const candidateKeys = new Set([
        ...extractAttachmentObjectKeys(parsedPages, usuarioId),
        ...extractCoverObjectKeys(parsedCover, usuarioId),
      ]);
      if (candidateKeys.size > 0) {
        await cleanupUnusedJournalMedia(usuarioId, candidateKeys);
      }
    }

    sendLog('CADERNO_EXCLUIDO', req, { usuario_id: usuarioId, client_id: clientId });
    return res.json({ message: 'Journal removed.' });
  } catch (err) {
    console.error('[journalController] deleteNotebook error:', err.message);
    return res.status(500).json({ error: 'Failed to delete journal.' });
  }
}

// =========================================================================
// 4. UPLOAD JOURNAL PHOTOGRAPH (POST /api/journal/notebooks/:clientId/media)
// =========================================================================
async function uploadJournalPhoto(req, res) {
  const usuarioId = req.usuarioId;
  const userInFlight = activeUserJournalUploads.get(usuarioId) || 0;
  if (userInFlight >= MAX_CONCURRENT_UPLOADS_PER_USER) {
    return res.status(429).json({ error: 'An image upload is already in progress for your account. Please wait a moment.' });
  }
  if (activeJournalUploads >= MAX_CONCURRENT_JOURNAL_UPLOADS) {
    return res.status(503).json({ error: 'Too many concurrent image uploads. Please try again in a moment.' });
  }
  activeJournalUploads += 1;
  activeUserJournalUploads.set(usuarioId, userInFlight + 1);
  try {
    const clientId = String(req.params.clientId || '').trim().slice(0, 120);
    if (!clientId) {
      return res.status(400).json({ error: 'Journal identifier is required.' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image file uploaded. Please select an image using the "photo" field.' });
    }

    const { buffer, mimetype, size } = req.file;
    if (size > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image file too large. Maximum size allowed is 5 MB.' });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(mimetype) || !hasValidImageMagicBytes(buffer, mimetype)) {
      return res.status(400).json({ error: 'Invalid image format. Please upload JPEG, PNG, or WebP.' });
    }

    // SEC-08: Verify notebook exists AND belongs to the authenticated user before storing in MinIO
    const [nbRows] = await pool.query(
      'SELECT id, usuario_id FROM cadernos WHERE client_id = ? AND usuario_id = ? LIMIT 1',
      [clientId, usuarioId]
    );
    if (nbRows.length === 0) {
      return res.status(404).json({ error: 'Journal not found or not owned by your account. Save the journal before uploading media.' });
    }

    // SEC-08: Enforce per-user media attachment quota across all owned notebooks
    const entitlement = await evaluateUserEntitlement(pool, usuarioId);
    const isPro = entitlement?.papel === 'premium' || entitlement?.papel === 'admin';
    const maxMedia = isPro ? MAX_JOURNAL_MEDIA_PRO : MAX_JOURNAL_MEDIA_FREE;
    const [allNotebooks] = await pool.query(
      'SELECT paginas_json, capa_json FROM cadernos WHERE usuario_id = ?',
      [usuarioId]
    );
    let totalAttachments = 0;
    for (const row of allNotebooks) {
      const pages = parseJsonSafe(row.paginas_json, []);
      if (Array.isArray(pages)) {
        for (const p of pages) {
          if (p && Array.isArray(p.attachments)) totalAttachments += p.attachments.length;
          if (p && Array.isArray(p.anexos)) totalAttachments += p.anexos.length;
        }
      }
      const cover = parseJsonSafe(row.capa_json, null);
      if (cover && Array.isArray(cover.elements)) {
        for (const el of cover.elements) {
          if (el && el.kind === 'image' && typeof el.objectKey === 'string' && el.objectKey.startsWith('journal/')) {
            totalAttachments += 1;
          }
        }
      }
    }
    if (totalAttachments >= maxMedia) {
      return res.status(403).json(
        buildPlanLimitError({
          feature: 'journal_media',
          resourceLabel: 'journal photographs',
          currentUsage: totalAttachments,
          freePlanLimit: MAX_JOURNAL_MEDIA_FREE,
          proPlanLimit: MAX_JOURNAL_MEDIA_PRO,
          isPremium: isPro
        })
      );
    }

    const { objectKey, url } = await uploadJournalMedia(buffer, mimetype, usuarioId, clientId);

    sendLog('JOURNAL_MEDIA_UPLOADED', req, {
      usuario_id: usuarioId,
      notebook_id: clientId,
      objectKey,
      size,
      mimetype
    });

    return res.status(201).json({
      objectKey,
      url,
      mimeType: mimetype,
      size
    });
  } catch (err) {
    console.error('[journalController] uploadJournalPhoto error:', err.message);
    return res.status(500).json({ error: 'Failed to upload journal photograph.' });
  } finally {
    activeJournalUploads = Math.max(0, activeJournalUploads - 1);
    const remaining = (activeUserJournalUploads.get(usuarioId) || 1) - 1;
    if (remaining <= 0) activeUserJournalUploads.delete(usuarioId);
    else activeUserJournalUploads.set(usuarioId, remaining);
  }
}

// =========================================================================
// 5. STREAM PRIVATE JOURNAL PHOTOGRAPH (GET /api/journal/media/:usuarioId/:notebookId/:filename)
// =========================================================================
async function getJournalMedia(req, res) {
  try {
    const reqUserId = Number(req.usuarioId);
    const paramUserId = Number(req.params.usuarioId);
    const notebookId = String(req.params.notebookId || '');
    const filename = String(req.params.filename || '');

    if (!reqUserId || reqUserId !== paramUserId) {
      return res.status(403).json({ error: 'You do not have permission to access this journal photograph.' });
    }

    if (
      !notebookId || !filename ||
      notebookId.includes('..') || notebookId.includes('/') || notebookId.includes('\\') ||
      filename.includes('..') || filename.includes('/') || filename.includes('\\')
    ) {
      return res.status(400).json({ error: 'Invalid media path.' });
    }

    const objectKey = `journal/${paramUserId}/${notebookId}/${filename}`;
    const stream = await getJournalMediaStream(objectKey);

    if (filename.endsWith('.png')) {
      res.setHeader('Content-Type', 'image/png');
    } else if (filename.endsWith('.webp')) {
      res.setHeader('Content-Type', 'image/webp');
    } else {
      res.setHeader('Content-Type', 'image/jpeg');
    }
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    stream.on('error', () => {
      if (!res.headersSent) res.status(404).json({ error: 'Journal photograph not found.' });
    });
    stream.pipe(res);
  } catch (err) {
    return res.status(404).json({ error: 'Journal photograph not found.' });
  }
}

// =========================================================================
// 5b. LIST USER'S OWN UPLOADED MEDIA (GET /api/journal/media)
// =========================================================================
async function listJournalMedia(req, res) {
  const usuarioId = Number(req.usuarioId);
  if (!usuarioId) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  try {
    const items = await listUserJournalMedia(usuarioId);
    return res.json({ items });
  } catch (err) {
    console.warn('[journalController] listJournalMedia warning:', err.message);
    return res.json({ items: [] });
  }
}

// =========================================================================
// 6. FOCUS MODE ENTITLEMENT CHECK (GET /api/journal/focus-mode/access)
// =========================================================================
async function checkFocusModeAccess(req, res) {
  try {
    const usuarioId = req.usuarioId;
    if (!usuarioId) {
      return res.status(401).json({
        allowed: false,
        code: 'AUTH_REQUIRED',
        feature: 'focus_mode',
        error: 'Sign in with a Pro Sender Club account to use Focus Mode.',
        upgradeDestination: '/clube-pro',
      });
    }

    const entitlement = await evaluateUserEntitlement(pool, usuarioId);
    if (!entitlement || !entitlement.isPro) {
      return res.status(403).json({
        allowed: false,
        code: 'PREMIUM_REQUIRED',
        feature: 'focus_mode',
        error: 'Focus Mode is an exclusive benefit of the Pro Sender Club.',
        upgradeAvailable: true,
        upgradeDestination: '/clube-pro',
        plan: entitlement?.plan || 'Free',
      });
    }

    return res.json({
      allowed: true,
      feature: 'focus_mode',
      plan: entitlement.plan,
      isPro: true,
    });
  } catch (err) {
    console.error('[journalController] checkFocusModeAccess error:', err.message);
    return res.status(500).json({
      allowed: false,
      error: 'Unable to verify Focus Mode access right now.',
    });
  }
}

// =========================================================================
// 7. SAVE COLLECTION TABLE LAYOUTS (PUT /api/journal/collection-layout)
// =========================================================================
async function saveCollectionLayouts(req, res) {
  try {
    const usuarioId = req.usuarioId;
    if (!usuarioId) {
      return res.status(401).json({ error: 'Authentication required to save collection layout.' });
    }

    const layouts = req.body?.layouts;
    if (!layouts || typeof layouts !== 'object' || Array.isArray(layouts)) {
      return res.status(400).json({ error: 'A layouts map object is required.' });
    }

    const entries = Object.entries(layouts);
    if (entries.length === 0 || entries.length > 50) {
      return res.status(400).json({ error: 'Layouts must contain between 1 and 50 journal entries.' });
    }

    const normalizedUpdates = [];
    for (const [rawClientId, rawLayout] of entries) {
      const clientId = String(rawClientId || '').trim().slice(0, 120);
      if (!clientId) {
        return res.status(400).json({ error: 'Invalid journal identifier in layout map.' });
      }
      const check = validateAndNormalizeCollectionLayout(rawLayout, clientId);
      if (!check.ok) {
        return res.status(check.status || 400).json({ error: check.error });
      }
      normalizedUpdates.push({
        clientId,
        jsonValue: check.value ? JSON.stringify(check.value) : null,
      });
    }

    let updatedCount = 0;
    if (typeof pool.getConnection === 'function') {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        for (const item of normalizedUpdates) {
          const [result] = await conn.query(
            `UPDATE cadernos
             SET collection_layout_json = ?
             WHERE usuario_id = ? AND client_id = ?`,
            [item.jsonValue, usuarioId, item.clientId]
          );
          if (result && result.affectedRows > 0) {
            updatedCount += result.affectedRows;
          }
        }
        await conn.commit();
      } catch (txErr) {
        await conn.rollback();
        throw txErr;
      } finally {
        conn.release();
      }
    } else {
      for (const item of normalizedUpdates) {
        const [result] = await pool.query(
          `UPDATE cadernos
           SET collection_layout_json = ?
           WHERE usuario_id = ? AND client_id = ?`,
          [item.jsonValue, usuarioId, item.clientId]
        );
        if (result && result.affectedRows > 0) {
          updatedCount += result.affectedRows;
        }
      }
    }

    return res.json({
      message: 'Collection layout saved.',
      updatedCount,
    });
  } catch (err) {
    console.error('[journalController] saveCollectionLayouts error:', err.message);
    return res.status(500).json({ error: 'Failed to save collection layout.' });
  }
}

// =========================================================================
// 8. LIST AUTHENTICATED USER'S LIKED JOURNAL PAGES (GET /api/journal/liked-pages)
// =========================================================================
async function listLikedPages(req, res) {
  try {
    const usuarioId = req.usuarioId;
    if (!usuarioId) {
      return res.status(401).json({ error: 'Authentication required to view liked pages.' });
    }

    res.setHeader('Cache-Control', 'private, no-store');

    const [rows] = await pool.query(
      `SELECT id, client_id, nome, cor_capa, paginas_json, criado_em, atualizado_em
       FROM cadernos
       WHERE usuario_id = ?
       ORDER BY atualizado_em DESC, criado_em DESC`,
      [usuarioId]
    );

    const likedPages = [];
    const seenIds = new Set();

    for (const row of rows) {
      const parsedPages = parseJsonSafe(row.paginas_json, []);
      if (!Array.isArray(parsedPages)) continue;

      for (let idx = 0; idx < parsedPages.length; idx += 1) {
        const page = parsedPages[idx];
        if (!page || typeof page !== 'object' || !page.favoritado) continue;
        const pageId = typeof page.id === 'string' || typeof page.id === 'number'
          ? String(page.id).trim()
          : '';
        if (!pageId) continue;

        const uniqueId = `${row.client_id}::${pageId}`;
        if (seenIds.has(uniqueId)) continue;
        seenIds.add(uniqueId);

        const likedAt =
          (typeof page.likedAt === 'string' && page.likedAt) ||
          (typeof page.atualizadoEm === 'string' && page.atualizadoEm) ||
          (typeof page.criadoEm === 'string' && page.criadoEm) ||
          (row.atualizado_em ? new Date(row.atualizado_em).toISOString() : null);

        likedPages.push({
          id: uniqueId,
          journalId: row.client_id,
          journalTitle: row.nome,
          journalCoverColor: row.cor_capa || 'marrom',
          pageId,
          pageNumber: idx + 1,
          pageIndex: idx,
          likedAt,
          page,
        });
      }
    }

    likedPages.sort((a, b) => {
      const ta = a.likedAt ? Date.parse(a.likedAt) : 0;
      const tb = b.likedAt ? Date.parse(b.likedAt) : 0;
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });

    return res.json({ likedPages });
  } catch (err) {
    console.error('[journalController] listLikedPages error:', err.message);
    return res.status(500).json({ error: 'Unable to load your liked pages.' });
  }
}

// =========================================================================
// 9. TOGGLE LIKE STATUS ON A SPECIFIC PAGE (PUT /api/journal/notebooks/:clientId/pages/:pageId/like)
// =========================================================================
async function setPageLike(req, res) {
  try {
    const usuarioId = req.usuarioId;
    if (!usuarioId) {
      return res.status(401).json({ error: 'Authentication required to like a journal page.' });
    }

    res.setHeader('Cache-Control', 'private, no-store');

    const clientId = String(req.params?.clientId || '').trim().slice(0, 120);
    const pageId = String(req.params?.pageId || '').trim().slice(0, 120);
    const liked = req.body?.liked;

    if (!clientId || !pageId) {
      return res.status(400).json({ error: 'Journal and page identifiers are required.' });
    }
    if (typeof liked !== 'boolean') {
      return res.status(400).json({ error: 'Liked state must be a boolean.' });
    }

    const conn = typeof pool.getConnection === 'function' ? await pool.getConnection() : null;
    const runner = conn || pool;

    try {
      if (conn) await conn.beginTransaction();

      const selectSql = conn
        ? 'SELECT id, nome, paginas_json FROM cadernos WHERE usuario_id = ? AND client_id = ? FOR UPDATE'
        : 'SELECT id, nome, paginas_json FROM cadernos WHERE usuario_id = ? AND client_id = ?';

      const [rows] = await runner.query(selectSql, [usuarioId, clientId]);
      if (!rows || rows.length === 0) {
        if (conn) await conn.rollback();
        return res.status(404).json({ error: 'Journal not found for this account.' });
      }

      const row = rows[0];
      const pages = parseJsonSafe(row.paginas_json, []);
      if (!Array.isArray(pages)) {
        if (conn) await conn.rollback();
        return res.status(404).json({ error: 'Page not found in this journal.' });
      }

      const targetIndex = pages.findIndex((p) => p && String(p.id) === pageId);
      if (targetIndex < 0) {
        if (conn) await conn.rollback();
        return res.status(404).json({ error: 'Page not found in this journal.' });
      }

      const nowIso = new Date().toISOString();
      const targetPage = pages[targetIndex];
      const updatedPage = {
        ...targetPage,
        favoritado: liked,
      };
      if (liked) {
        updatedPage.likedAt =
          typeof targetPage.likedAt === 'string' && targetPage.likedAt
            ? targetPage.likedAt
            : nowIso;
      } else {
        delete updatedPage.likedAt;
      }

      const nextPages = [...pages];
      nextPages[targetIndex] = updatedPage;

      await runner.query(
        'UPDATE cadernos SET paginas_json = ? WHERE usuario_id = ? AND client_id = ?',
        [JSON.stringify(nextPages), usuarioId, clientId]
      );

      if (conn) await conn.commit();

      sendLog(liked ? 'JOURNAL_PAGE_LIKED' : 'JOURNAL_PAGE_UNLIKED', req, {
        usuario_id: usuarioId,
        client_id: clientId,
        page_id: pageId,
      });

      return res.json({
        ok: true,
        id: `${clientId}::${pageId}`,
        journalId: clientId,
        journalTitle: row.nome,
        pageId,
        pageNumber: targetIndex + 1,
        pageIndex: targetIndex,
        liked,
        likedAt: updatedPage.likedAt || null,
      });
    } catch (txErr) {
      if (conn) await conn.rollback();
      throw txErr;
    } finally {
      if (conn) conn.release();
    }
  } catch (err) {
    console.error('[journalController] setPageLike error:', err.message);
    return res.status(500).json({ error: 'Failed to update page like status.' });
  }
}

module.exports = {
  listNotebooks,
  upsertNotebook,
  updateNotebookCover,
  renameNotebookTitle,
  deleteNotebook,
  uploadJournalPhoto,
  getJournalMedia,
  listJournalMedia,
  checkFocusModeAccess,
  saveCollectionLayouts,
  listLikedPages,
  setPageLike,
};
