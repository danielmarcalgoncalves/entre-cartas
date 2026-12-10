const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const express = require('express');
const http = require('node:http');

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_secret_at_least_thirty_two_characters_long_12345';
process.env.NODE_ENV = 'test';

function createInMemoryJournalDb() {
  const rows = [];

  const runQuery = async (sql, params = []) => {
    const norm = String(sql).replace(/\s+/g, ' ').trim();

    if (
      norm.startsWith(
        'SELECT id, client_id, nome, cor_capa, paginas_json, criado_em, atualizado_em FROM cadernos WHERE usuario_id = ?'
      )
    ) {
      const uid = Number(params[0]);
      const matched = rows
        .filter((r) => Number(r.usuario_id) === uid)
        .map((r) => ({ ...r }));
      return [matched];
    }

    if (norm.startsWith('SELECT id, nome, paginas_json FROM cadernos WHERE usuario_id = ? AND client_id = ?')) {
      const uid = Number(params[0]);
      const clientId = String(params[1]);
      const matched = rows
        .filter((r) => Number(r.usuario_id) === uid && r.client_id === clientId)
        .map((r) => ({ ...r }));
      return [matched];
    }

    if (norm.startsWith('UPDATE cadernos SET paginas_json = ? WHERE usuario_id = ? AND client_id = ?')) {
      const [paginasJson, uid, clientId] = params;
      const target = rows.find(
        (r) => Number(r.usuario_id) === Number(uid) && r.client_id === String(clientId)
      );
      if (!target) return [{ affectedRows: 0 }];
      target.paginas_json = paginasJson;
      target.atualizado_em = new Date().toISOString();
      return [{ affectedRows: 1 }];
    }

    if (norm.startsWith('DELETE FROM cadernos WHERE usuario_id = ? AND client_id = ?')) {
      const [uid, clientId] = params;
      const idx = rows.findIndex(
        (r) => Number(r.usuario_id) === Number(uid) && r.client_id === String(clientId)
      );
      if (idx < 0) return [{ affectedRows: 0 }];
      rows.splice(idx, 1);
      return [{ affectedRows: 1 }];
    }

    throw new Error(`Unexpected SQL in liked-pages test mock: ${norm}`);
  };

  return {
    rows,
    pool: {
      query: runQuery,
      async getConnection() {
        return {
          query: runQuery,
          async beginTransaction() {},
          async commit() {},
          async rollback() {},
          release() {},
        };
      },
    },
  };
}

function loadJournalController(mockPool) {
  const originalLoad = Module._load;
  const controllerPath = require.resolve('../src/controllers/journalController');
  delete require.cache[controllerPath];
  const loggedEvents = [];

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '../config/database') {
      return { pool: mockPool };
    }
    if (request === '../services/logClient') {
      return {
        sendLog: (acao, _req, detalhes) => loggedEvents.push({ acao, detalhes }),
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return {
      ctrl: require('../src/controllers/journalController'),
      loggedEvents,
    };
  } finally {
    Module._load = originalLoad;
  }
}

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('Liked Pages API: router rejects unauthenticated requests with 401', async () => {
  const routesPath = require.resolve('../src/routes/journalRoutes');
  delete require.cache[routesPath];
  const journalRoutes = require('../src/routes/journalRoutes');

  const app = express();
  app.use(express.json());
  app.use('/api/journal', journalRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = server.address().port;
    const listRes = await fetch(`http://127.0.0.1:${port}/api/journal/liked-pages`);
    assert.equal(listRes.status, 401);

    const likeRes = await fetch(
      `http://127.0.0.1:${port}/api/journal/notebooks/caderno-1/pages/pag-1/like`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ liked: true }),
      }
    );
    assert.equal(likeRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Liked Pages API: enforces strict user isolation and returns live metadata without duplicates', async () => {
  const db = createInMemoryJournalDb();
  db.rows.push(
    {
      id: 1,
      usuario_id: 101,
      client_id: 'nb-autumn',
      nome: 'Autumn Notes',
      cor_capa: 'marrom',
      criado_em: '2026-10-01T10:00:00.000Z',
      atualizado_em: '2026-10-02T10:00:00.000Z',
      paginas_json: JSON.stringify([
        {
          id: 'p-1',
          titulo: 'First Day',
          conteudo: 'Morning rain on the window.',
          favoritado: false,
        },
        {
          id: 'p-2',
          titulo: 'Second Day',
          conteudo: 'Warm tea and cedarwood.',
          favoritado: true,
          likedAt: '2026-10-02T09:00:00.000Z',
        },
        {
          id: 'p-2',
          titulo: 'Duplicate Guard',
          conteudo: 'Should be deduplicated',
          favoritado: true,
        },
      ]),
    },
    {
      id: 2,
      usuario_id: 202,
      client_id: 'nb-other-user',
      nome: 'Private Volume',
      cor_capa: 'vinho',
      criado_em: '2026-10-01T10:00:00.000Z',
      atualizado_em: '2026-10-02T10:00:00.000Z',
      paginas_json: JSON.stringify([
        {
          id: 'p-secret',
          titulo: 'Secret',
          conteudo: 'Belongs exclusively to user 202.',
          favoritado: true,
          likedAt: '2026-10-03T10:00:00.000Z',
        },
      ]),
    }
  );

  const { ctrl } = loadJournalController(db.pool);

  const resUser101 = createMockRes();
  await ctrl.listLikedPages({ usuarioId: 101 }, resUser101);
  assert.equal(resUser101.statusCode, 200);
  assert.equal(resUser101.headers['cache-control'], 'private, no-store');
  assert.equal(resUser101.body.likedPages.length, 1);
  assert.equal(resUser101.body.likedPages[0].journalId, 'nb-autumn');
  assert.equal(resUser101.body.likedPages[0].journalTitle, 'Autumn Notes');
  assert.equal(resUser101.body.likedPages[0].pageId, 'p-2');
  assert.equal(resUser101.body.likedPages[0].pageNumber, 2);
  assert.equal(resUser101.body.likedPages[0].page.conteudo, 'Warm tea and cedarwood.');

  const resUser202 = createMockRes();
  await ctrl.listLikedPages({ usuarioId: 202 }, resUser202);
  assert.equal(resUser202.body.likedPages.length, 1);
  assert.equal(resUser202.body.likedPages[0].pageId, 'p-secret');
});

test('Liked Pages API: setPageLike toggles favoritado without altering content and blocks cross-user access', async () => {
  const db = createInMemoryJournalDb();
  const originalAttachments = [
    {
      id: 'att-1',
      objectKey: 'journal/101/nb-1/photo.jpg',
      url: '/api/journal/media/101/nb-1/photo.jpg',
      width: 180,
      height: 180,
      x: 40,
      y: 60,
      rotation: 0,
      zIndex: 1,
      style: 'polaroid',
    },
  ];

  db.rows.push({
    id: 1,
    usuario_id: 101,
    client_id: 'nb-1',
    nome: 'Travel Diary',
    cor_capa: 'verde',
    criado_em: '2026-10-01T10:00:00.000Z',
    atualizado_em: '2026-10-01T10:00:00.000Z',
    paginas_json: JSON.stringify([
      {
        id: 'pag-alpha',
        titulo: 'Station',
        conteudo: 'Leaving before dawn.',
        favoritado: false,
        attachments: originalAttachments,
      },
    ]),
  });

  const { ctrl, loggedEvents } = loadJournalController(db.pool);

  // Cross-user attempt fails with 404
  const crossRes = createMockRes();
  await ctrl.setPageLike(
    { usuarioId: 999, params: { clientId: 'nb-1', pageId: 'pag-alpha' }, body: { liked: true } },
    crossRes
  );
  assert.equal(crossRes.statusCode, 404);

  // Invalid boolean fails with 400
  const badRes = createMockRes();
  await ctrl.setPageLike(
    { usuarioId: 101, params: { clientId: 'nb-1', pageId: 'pag-alpha' }, body: { liked: 'yes' } },
    badRes
  );
  assert.equal(badRes.statusCode, 400);

  // Owner likes page -> persists likedAt and leaves attachments/text untouched
  const likeRes = createMockRes();
  await ctrl.setPageLike(
    { usuarioId: 101, params: { clientId: 'nb-1', pageId: 'pag-alpha' }, body: { liked: true } },
    likeRes
  );
  assert.equal(likeRes.statusCode, 200);
  assert.equal(likeRes.body.liked, true);
  assert.equal(likeRes.body.pageId, 'pag-alpha');
  assert.equal(likeRes.body.pageNumber, 1);
  assert.ok(likeRes.body.likedAt);
  assert.equal(loggedEvents[0].acao, 'JOURNAL_PAGE_LIKED');

  // Calling like again keeps original likedAt and creates zero duplicates
  const duplicateLikeRes = createMockRes();
  await ctrl.setPageLike(
    { usuarioId: 101, params: { clientId: 'nb-1', pageId: 'pag-alpha' }, body: { liked: true } },
    duplicateLikeRes
  );
  assert.equal(duplicateLikeRes.body.likedAt, likeRes.body.likedAt);

  // Verify live list reflects rename + edit without stale data
  db.rows[0].nome = 'Travel Diary (Renamed)';
  const listAfterRename = createMockRes();
  await ctrl.listLikedPages({ usuarioId: 101 }, listAfterRename);
  assert.equal(listAfterRename.body.likedPages.length, 1);
  assert.equal(listAfterRename.body.likedPages[0].journalTitle, 'Travel Diary (Renamed)');
  assert.deepEqual(listAfterRename.body.likedPages[0].page.attachments, originalAttachments);

  // Unlike removes relationship from Liked Pages while keeping original page content intact
  const unlikeRes = createMockRes();
  await ctrl.setPageLike(
    { usuarioId: 101, params: { clientId: 'nb-1', pageId: 'pag-alpha' }, body: { liked: false } },
    unlikeRes
  );
  assert.equal(unlikeRes.statusCode, 200);
  assert.equal(unlikeRes.body.liked, false);
  assert.equal(loggedEvents[loggedEvents.length - 1].acao, 'JOURNAL_PAGE_UNLIKED');

  const storedPages = JSON.parse(db.rows[0].paginas_json);
  assert.equal(storedPages.length, 1);
  assert.equal(storedPages[0].conteudo, 'Leaving before dawn.');
  assert.deepEqual(storedPages[0].attachments, originalAttachments);
  assert.equal(storedPages[0].favoritado, false);

  const listAfterUnlike = createMockRes();
  await ctrl.listLikedPages({ usuarioId: 101 }, listAfterUnlike);
  assert.equal(listAfterUnlike.body.likedPages.length, 0);
});

test('Liked Pages API: deleted pages and deleted journals immediately vanish from likedPages', async () => {
  const db = createInMemoryJournalDb();
  db.rows.push({
    id: 1,
    usuario_id: 101,
    client_id: 'nb-1',
    nome: 'Ephemeral Notes',
    cor_capa: 'marrom',
    criado_em: '2026-10-01T10:00:00.000Z',
    atualizado_em: '2026-10-01T10:00:00.000Z',
    paginas_json: JSON.stringify([
      { id: 'p-a', conteudo: 'First', favoritado: true, likedAt: '2026-10-01T11:00:00.000Z' },
      { id: 'p-b', conteudo: 'Second', favoritado: true, likedAt: '2026-10-01T12:00:00.000Z' },
    ]),
  });

  const { ctrl } = loadJournalController(db.pool);

  // Delete p-a from pages
  db.rows[0].paginas_json = JSON.stringify([
    { id: 'p-b', conteudo: 'Second', favoritado: true, likedAt: '2026-10-01T12:00:00.000Z' },
  ]);
  const afterPageDelete = createMockRes();
  await ctrl.listLikedPages({ usuarioId: 101 }, afterPageDelete);
  assert.equal(afterPageDelete.body.likedPages.length, 1);
  assert.equal(afterPageDelete.body.likedPages[0].pageId, 'p-b');
  assert.equal(afterPageDelete.body.likedPages[0].pageNumber, 1);

  // Delete entire journal
  await db.pool.query('DELETE FROM cadernos WHERE usuario_id = ? AND client_id = ?', [101, 'nb-1']);
  const afterJournalDelete = createMockRes();
  await ctrl.listLikedPages({ usuarioId: 101 }, afterJournalDelete);
  assert.equal(afterJournalDelete.body.likedPages.length, 0);
});
