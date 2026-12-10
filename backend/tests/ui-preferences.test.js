const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const express = require('express');
const http = require('node:http');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_at_least_thirty_two_characters_long_12345';
process.env.NODE_ENV = 'test';

function createInMemoryUsersDb() {
  const users = new Map();
  users.set(10, {
    id: 10,
    nome: 'Alice',
    email: 'alice@example.com',
    papel: 'usuario',
    foto_url: null,
    bio: null,
    onboarding_concluido: 0,
    ui_preferences_json: null,
    criado_em: '2026-12-01T00:00:00.000Z',
  });
  users.set(20, {
    id: 20,
    nome: 'Bob',
    email: 'bob@example.com',
    papel: 'usuario',
    foto_url: null,
    bio: null,
    onboarding_concluido: 0,
    ui_preferences_json: null,
    criado_em: '2026-12-01T00:00:00.000Z',
  });

  return {
    users,
    pool: {
      async query(sql, params = []) {
        const normalizedSql = String(sql).replace(/\s+/g, ' ').trim();

        if (
          normalizedSql.startsWith('SELECT id, nome, email, papel, foto_url, bio, onboarding_concluido, ui_preferences_json') ||
          normalizedSql.startsWith('SELECT ui_preferences_json FROM usuarios WHERE id = ?')
        ) {
          const userId = Number(params[params.length - 1]);
          const row = users.get(userId);
          return [row ? [{ ...row }] : []];
        }

        if (normalizedSql.startsWith('UPDATE usuarios SET ')) {
          const userId = Number(params[params.length - 1]);
          const row = users.get(userId);
          if (!row) return [{ affectedRows: 0 }];

          const setClause = normalizedSql.slice('UPDATE usuarios SET '.length, normalizedSql.indexOf(' WHERE id = ?'));
          const assignments = setClause.split(',').map((s) => s.trim());
          assignments.forEach((assign, idx) => {
            const col = assign.split('=')[0].trim();
            row[col] = params[idx];
          });
          return [{ affectedRows: 1 }];
        }

        throw new Error(`Unexpected SQL in test mock: ${normalizedSql}`);
      },
    },
  };
}

function loadProfileController(mockPool) {
  const originalLoad = Module._load;
  const controllerPath = require.resolve('../src/controllers/profileController');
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
        },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return {
      ctrl: require('../src/controllers/profileController'),
      loggedEvents,
    };
  } finally {
    Module._load = originalLoad;
  }
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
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

test('Profile & UI Preferences API: enforces 401 authentication on GET/PUT /api/profile', async () => {
  const routesPath = require.resolve('../src/routes/profileRoutes');
  delete require.cache[routesPath];
  const profileRoutes = require('../src/routes/profileRoutes');

  const app = express();
  app.use(express.json());
  app.use('/api/profile', profileRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = server.address().port;
    for (const method of ['GET', 'PUT']) {
      const response = await fetch(`http://127.0.0.1:${port}/api/profile`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body:
          method === 'PUT'
            ? JSON.stringify({ myCollectionSaveAnimation: { journalPageEditMode: true } })
            : undefined,
      });
      assert.equal(response.status, 401, `${method} /api/profile must enforce authentication`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('uiPreferences utility normalizes null, empty, and malformed JSON safely', () => {
  const { parseUiPreferences } = require('../src/utils/uiPreferences');

  const expectedDefault = {
    myCollectionSaveAnimation: {
      journalPageEditMode: false,
      journalWritingMode: false,
      journalCoverEditMode: false,
    },
  };

  assert.deepEqual(parseUiPreferences(null), expectedDefault);
  assert.deepEqual(parseUiPreferences(''), expectedDefault);
  assert.deepEqual(parseUiPreferences('{bad-json'), expectedDefault);
  assert.deepEqual(
    parseUiPreferences(JSON.stringify({ myCollectionSaveAnimation: { journalWritingMode: 1 } })),
    {
      myCollectionSaveAnimation: {
        journalPageEditMode: false,
        journalWritingMode: true,
        journalCoverEditMode: false,
      },
    }
  );
});

test('Profile & UI Preferences API: persists each of the three first-save contexts independently', async () => {
  const db = createInMemoryUsersDb();
  const { ctrl } = loadProfileController(db.pool);

  // Initial profile has all three false
  const initialRes = createMockRes();
  await ctrl.getProfile({ usuarioId: 10 }, initialRes);
  assert.equal(initialRes.statusCode, 200);
  assert.deepEqual(initialRes.body.usuario.ui_preferences.myCollectionSaveAnimation, {
    journalPageEditMode: false,
    journalWritingMode: false,
    journalCoverEditMode: false,
  });

  // 1. Complete Page Edit Mode only
  const res1 = createMockRes();
  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: {},
      body: { myCollectionSaveAnimation: { journalPageEditMode: true } },
    },
    res1
  );
  assert.equal(res1.statusCode, 200);
  assert.deepEqual(res1.body.usuario.ui_preferences.myCollectionSaveAnimation, {
    journalPageEditMode: true,
    journalWritingMode: false,
    journalCoverEditMode: false,
  });

  // 2. Complete Writing Mode — preserves Page Edit Mode and leaves Cover Edit Mode false
  const res2 = createMockRes();
  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: {},
      body: { myCollectionSaveAnimation: { journalWritingMode: true } },
    },
    res2
  );
  assert.equal(res2.statusCode, 200);
  assert.deepEqual(res2.body.usuario.ui_preferences.myCollectionSaveAnimation, {
    journalPageEditMode: true,
    journalWritingMode: true,
    journalCoverEditMode: false,
  });

  // 3. Complete Cover Edit Mode — all three now true
  const res3 = createMockRes();
  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: {},
      body: { myCollectionSaveAnimation: { journalCoverEditMode: true } },
    },
    res3
  );
  assert.equal(res3.statusCode, 200);
  assert.deepEqual(res3.body.usuario.ui_preferences.myCollectionSaveAnimation, {
    journalPageEditMode: true,
    journalWritingMode: true,
    journalCoverEditMode: true,
  });
  assert.equal(res3.body.usuario.ui_preferences_json, undefined);
});

test('Profile & UI Preferences API: enforces strict per-user isolation', async () => {
  const db = createInMemoryUsersDb();
  const { ctrl } = loadProfileController(db.pool);

  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: {},
      body: {
        myCollectionSaveAnimation: {
          journalPageEditMode: true,
          journalWritingMode: true,
          journalCoverEditMode: true,
        },
      },
    },
    createMockRes()
  );

  const bobRes = createMockRes();
  await ctrl.getProfile({ usuarioId: 20 }, bobRes);
  assert.equal(bobRes.statusCode, 200);
  assert.deepEqual(bobRes.body.usuario.ui_preferences.myCollectionSaveAnimation, {
    journalPageEditMode: false,
    journalWritingMode: false,
    journalCoverEditMode: false,
  });
});

test('Profile & UI Preferences API: rejects invalid keys/types with 400 and blocks Anti-IDOR with 403', async () => {
  const db = createInMemoryUsersDb();
  const { ctrl, loggedEvents } = loadProfileController(db.pool);

  const badKeyRes = createMockRes();
  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: {},
      body: { myCollectionSaveAnimation: { unknownContext: true } },
    },
    badKeyRes
  );
  assert.equal(badKeyRes.statusCode, 400);

  const nonBoolRes = createMockRes();
  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: {},
      body: { myCollectionSaveAnimation: { journalPageEditMode: 'yes' } },
    },
    nonBoolRes
  );
  assert.equal(nonBoolRes.statusCode, 400);

  const idorParamRes = createMockRes();
  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: { id: '20' },
      body: { myCollectionSaveAnimation: { journalPageEditMode: true } },
    },
    idorParamRes
  );
  assert.equal(idorParamRes.statusCode, 403);
  assert.equal(idorParamRes.body.codigo, 'IDOR_BLOCK');

  const idorBodyRes = createMockRes();
  await ctrl.updateProfile(
    {
      usuarioId: 10,
      params: {},
      body: { usuario_id: 20, myCollectionSaveAnimation: { journalPageEditMode: true } },
    },
    idorBodyRes
  );
  assert.equal(idorBodyRes.statusCode, 403);
  assert.equal(idorBodyRes.body.codigo, 'IDOR_BLOCK');
  assert.equal(loggedEvents.length, 2);
});
