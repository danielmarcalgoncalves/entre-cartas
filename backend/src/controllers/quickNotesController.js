/**
 * quickNotesController.js
 * Manages each authenticated user's single persistent Quick Notes sheet.
 *
 * Security & Isolation:
 *   All database operations strictly scope to req.usuarioId injected by authMiddleware
 *   and reject any client-supplied user identifier overrides (Anti-IDOR).
 */

const { pool } = require('../config/database');
const { sendLog } = require('../services/logClient');

const MAX_QUICK_NOTE_CHARS = 50000;
const MAX_QUICK_NOTE_BYTES = 100000;

function setPrivateNoStore(res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
}

function rejectClientSuppliedUserId(req, res) {
  if (!req.body || typeof req.body !== 'object') return false;
  const candidate = req.body.usuario_id ?? req.body.user_id ?? req.body.userId;
  if (candidate === undefined || candidate === null || candidate === '') return false;

  if (Number(candidate) !== Number(req.usuarioId)) {
    sendLog('BLOQUEIO_IDOR_403', req, {
      motivo: 'Unauthorized quick note access attempt via client-supplied user ID',
      usuarioAutenticado: req.usuarioId,
      usuarioAlvo: candidate
    });
    res.status(403).json({
      error: 'Access denied (403 Forbidden - Anti-IDOR).',
      codigo: 'IDOR_BLOCK'
    });
    return true;
  }
  return false;
}

/**
 * GET /api/quick-notes
 * Retrieves the authenticated user's current Quick Notes page.
 */
async function getQuickNote(req, res) {
  setPrivateNoStore(res);
  try {
    const [rows] = await pool.query(
      'SELECT content, created_at, updated_at FROM user_quick_notes WHERE usuario_id = ? LIMIT 1',
      [req.usuarioId]
    );

    const row = rows && rows.length > 0 ? rows[0] : null;
    return res.json({
      content: row && typeof row.content === 'string' ? row.content : '',
      createdAt: row ? row.created_at || null : null,
      updatedAt: row ? row.updated_at || null : null
    });
  } catch (err) {
    console.error('[quickNotesController] getQuickNote error:', err.message);
    return res.status(500).json({ error: 'Failed to retrieve quick notes.' });
  }
}

/**
 * PUT /api/quick-notes
 * Creates or updates the authenticated user's single Quick Notes page.
 */
async function upsertQuickNote(req, res) {
  setPrivateNoStore(res);
  try {
    if (rejectClientSuppliedUserId(req, res)) return;

    if (!req.body || typeof req.body.content !== 'string') {
      return res.status(400).json({ error: 'Quick note content must be a string.' });
    }

    const normalized = req.body.content.replace(/\r\n?/g, '\n');

    if (normalized.length > MAX_QUICK_NOTE_CHARS) {
      return res.status(400).json({
        error: `Quick notes cannot exceed ${MAX_QUICK_NOTE_CHARS.toLocaleString('en-US')} characters.`,
        maxLength: MAX_QUICK_NOTE_CHARS
      });
    }

    if (Buffer.byteLength(normalized, 'utf8') > MAX_QUICK_NOTE_BYTES) {
      return res.status(400).json({
        error: `Quick notes exceed the maximum allowed size of ${MAX_QUICK_NOTE_BYTES.toLocaleString('en-US')} bytes.`,
        maxLength: MAX_QUICK_NOTE_CHARS
      });
    }

    await pool.query(
      `INSERT INTO user_quick_notes (usuario_id, content)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE
         content = VALUES(content),
         updated_at = CURRENT_TIMESTAMP`,
      [req.usuarioId, normalized]
    );

    const [rows] = await pool.query(
      'SELECT content, created_at, updated_at FROM user_quick_notes WHERE usuario_id = ? LIMIT 1',
      [req.usuarioId]
    );

    const row = rows && rows.length > 0 ? rows[0] : null;
    return res.json({
      content: row && typeof row.content === 'string' ? row.content : normalized,
      createdAt: row ? row.created_at || null : null,
      updatedAt: row ? row.updated_at || null : null
    });
  } catch (err) {
    console.error('[quickNotesController] upsertQuickNote error:', err.message);
    return res.status(500).json({ error: 'Failed to save quick notes.' });
  }
}

/**
 * DELETE /api/quick-notes
 * Clears the authenticated user's Quick Notes content without creating duplicate rows.
 */
async function clearQuickNote(req, res) {
  setPrivateNoStore(res);
  try {
    if (rejectClientSuppliedUserId(req, res)) return;

    await pool.query(
      "UPDATE user_quick_notes SET content = '', updated_at = CURRENT_TIMESTAMP WHERE usuario_id = ?",
      [req.usuarioId]
    );

    const [rows] = await pool.query(
      'SELECT created_at, updated_at FROM user_quick_notes WHERE usuario_id = ? LIMIT 1',
      [req.usuarioId]
    );

    const row = rows && rows.length > 0 ? rows[0] : null;
    return res.json({
      content: '',
      createdAt: row ? row.created_at || null : null,
      updatedAt: row ? row.updated_at || null : null
    });
  } catch (err) {
    console.error('[quickNotesController] clearQuickNote error:', err.message);
    return res.status(500).json({ error: 'Failed to clear quick notes.' });
  }
}

module.exports = {
  MAX_QUICK_NOTE_CHARS,
  MAX_QUICK_NOTE_BYTES,
  getQuickNote,
  upsertQuickNote,
  clearQuickNote
};
