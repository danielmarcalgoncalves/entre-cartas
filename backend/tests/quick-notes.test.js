const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const express = require('express');
const http = require('node:http');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_at_least_thirty_two_characters_long_12345';
process.env.NODE_ENV = 'test';

function createInMemoryNotesDb() {
  const store = new Map();

  return {
    store,
    pool: {
      async query(sql, params = []) {
        const normalizedSql = String(sql).replace(/\s+/g, ' ').trim();

        if (normalizedSql.startsWith('SELECT content, created_at, updated_at FROM user_quick_notes')) {
          const userId = Number(params[0]);
          const row = store.get(userId);
          return [row ? [{ ...row }] : []];
        }

        if (normalizedSql.startsWith('INSERT INTO user_quick_notes')) {
          const userId = Number(params[0]);
          const content = String(params[1]);
          const existing = store.get(userId);
          const now = new Date().toISOString();
          if (existing) {
            existing.content = content;
            existing.updated_at = now;
          } else {
            store.set(userId, {
              usuario_id: userId,
              content,
              created_at: now,
              updated_at: now
            });
          }
          return [{ affectedRows: 1 }];
        }

        if (normalizedSql.startsWith('UPDATE user_quick_notes SET content =')) {
          const userId = Number(params[0]);
          const existing = store.get(userId);
          if (existing) {
            existing.content = '';
            existing.updated_at = new Date().toISOString();
            return [{ affectedRows: 1 }];
          }
          return [{ affectedRows: 0 }];
        }

        if (normalizedSql.startsWith('SELECT created_at, updated_at FROM user_quick_notes')) {
          const userId = Number(params[0]);
          const row = store.get(userId);
          return [row ? [{ created_at: row.created_at, updated_at: row.updated_at }] : []];
        }

        throw new Error(`Unexpected SQL in test mock: ${normalizedSql}`);
      }
    }
  };
}

function loadQuickNotesController(mockPool) {
  const originalLoad = Module._load;
  const controllerPath = require.resolve('../src/controllers/quickNotesController');
  delete require.cache[controllerPath];

  const loggedEvents = [];

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '../config/database') {
      return { pool: mockPool };
    }
    if (request === '../services/logClient') {
      return {
        sendLog: (acao, _req, detalhes) => {
          loggedEvents.push({ acao, detalhes });
        }
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return {
      ctrl: require('../src/controllers/quickNotesController'),
      loggedEvents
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
    }
  };
}

test('Quick Notes API: router enforces authentication (401) for unauthenticated GET/PUT/DELETE', async () => {
  const routesPath = require.resolve('../src/routes/quickNotesRoutes');
  delete require.cache[routesPath];
  const quickNotesRoutes = require('../src/routes/quickNotesRoutes');

  const app = express();
  app.use(express.json());
  app.use('/api/quick-notes', quickNotesRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = server.address().port;
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const response = await fetch(`http://127.0.0.1:${port}/api/quick-notes`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'PUT' ? JSON.stringify({ content: 'leak' }) : undefined
      });
      assert.equal(response.status, 401, `${method} must reject unauthenticated requests with 401`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Quick Notes API: returns empty note initially and sets private no-store cache headers', async () => {
  const db = createInMemoryNotesDb();
  const { ctrl } = loadQuickNotesController(db.pool);

  const res = createMockRes();
  await ctrl.getQuickNote({ usuarioId: 10 }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.content, '');
  assert.equal(res.body.createdAt, null);
  assert.equal(res.body.updatedAt, null);
  assert.match(res.headers['cache-control'], /no-store/);
  assert.equal(res.headers['pragma'], 'no-cache');
});

test('Quick Notes API: saves, normalizes CRLF, updates single row, and clears cleanly', async () => {
  const db = createInMemoryNotesDb();
  const { ctrl } = loadQuickNotesController(db.pool);

  const putRes = createMockRes();
  await ctrl.upsertQuickNote({ usuarioId: 10, body: { content: 'Line 1\r\nLine 2' } }, putRes);
  assert.equal(putRes.statusCode, 200);
  assert.equal(putRes.body.content, 'Line 1\nLine 2');
  assert.ok(putRes.body.createdAt);
  assert.ok(putRes.body.updatedAt);

  const getRes = createMockRes();
  await ctrl.getQuickNote({ usuarioId: 10 }, getRes);
  assert.equal(getRes.statusCode, 200);
  assert.equal(getRes.body.content, 'Line 1\nLine 2');

  // Empty string save is allowed
  const emptyPutRes = createMockRes();
  await ctrl.upsertQuickNote({ usuarioId: 10, body: { content: '' } }, emptyPutRes);
  assert.equal(emptyPutRes.statusCode, 200);
  assert.equal(emptyPutRes.body.content, '');

  // Rewrite and clear via DELETE without creating extra rows
  await ctrl.upsertQuickNote({ usuarioId: 10, body: { content: 'Fresh page' } }, createMockRes());
  const delRes = createMockRes();
  await ctrl.clearQuickNote({ usuarioId: 10, body: {} }, delRes);
  assert.equal(delRes.statusCode, 200);
  assert.equal(delRes.body.content, '');
  assert.equal(db.store.size, 1);

  const afterClearRes = createMockRes();
  await ctrl.getQuickNote({ usuarioId: 10 }, afterClearRes);
  assert.equal(afterClearRes.body.content, '');
});

test('Quick Notes API: enforces strict user isolation between accounts', async () => {
  const db = createInMemoryNotesDb();
  const { ctrl } = loadQuickNotesController(db.pool);

  await ctrl.upsertQuickNote({ usuarioId: 10, body: { content: 'Private note for Alice' } }, createMockRes());
  await ctrl.upsertQuickNote({ usuarioId: 20, body: { content: 'Private note for Bob' } }, createMockRes());

  const resAlice = createMockRes();
  await ctrl.getQuickNote({ usuarioId: 10 }, resAlice);
  assert.equal(resAlice.body.content, 'Private note for Alice');

  const resBob = createMockRes();
  await ctrl.getQuickNote({ usuarioId: 20 }, resBob);
  assert.equal(resBob.body.content, 'Private note for Bob');

  // Clearing Alice's note does not affect Bob
  await ctrl.clearQuickNote({ usuarioId: 10, body: {} }, createMockRes());
  const resBobAfter = createMockRes();
  await ctrl.getQuickNote({ usuarioId: 20 }, resBobAfter);
  assert.equal(resBobAfter.body.content, 'Private note for Bob');
});

test('Quick Notes API: validates content type, max size, and blocks Anti-IDOR userId overrides', async () => {
  const db = createInMemoryNotesDb();
  const { ctrl, loggedEvents } = loadQuickNotesController(db.pool);

  // Non-string content rejected
  const nonStrRes = createMockRes();
  await ctrl.upsertQuickNote({ usuarioId: 10, body: { content: 12345 } }, nonStrRes);
  assert.equal(nonStrRes.statusCode, 400);

  // Too large content rejected
  const oversizedRes = createMockRes();
  await ctrl.upsertQuickNote(
    { usuarioId: 10, body: { content: 'a'.repeat(ctrl.MAX_QUICK_NOTE_CHARS + 1) } },
    oversizedRes
  );
  assert.equal(oversizedRes.statusCode, 400);

  // Multi-byte UTF-8 exceeding byte budget rejected
  const byteOverflowRes = createMockRes();
  await ctrl.upsertQuickNote(
    { usuarioId: 10, body: { content: '✦'.repeat(40000) } },
    byteOverflowRes
  );
  assert.equal(byteOverflowRes.statusCode, 400);

  // Anti-IDOR blocks foreign usuario_id / user_id / userId on PUT and DELETE
  for (const field of ['usuario_id', 'user_id', 'userId']) {
    const idorPut = createMockRes();
    await ctrl.upsertQuickNote(
      { usuarioId: 10, body: { [field]: 99, content: 'Forged' } },
      idorPut
    );
    assert.equal(idorPut.statusCode, 403);
    assert.equal(idorPut.body.codigo, 'IDOR_BLOCK');

    const idorDel = createMockRes();
    await ctrl.clearQuickNote({ usuarioId: 10, body: { [field]: 99 } }, idorDel);
    assert.equal(idorDel.statusCode, 403);
  }
  assert.equal(loggedEvents.length, 6);
  assert.equal(db.store.size, 0);
});
