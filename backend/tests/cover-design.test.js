const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadJournalController(mockDbImpl, options = {}) {
  const originalLoad = Module._load;
  const controllerPath = require.resolve('../src/controllers/journalController');
  delete require.cache[controllerPath];

  const deletedMediaKeys = [];

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '../config/database') {
      return { pool: mockDbImpl };
    }
    if (request === '../utils/entitlement') {
      return {
        evaluateUserEntitlement: async () => ({
          usuarioId: 1,
          plan: 'Pro',
          papel: 'premium',
          isPro: true,
          isAdmin: false,
        }),
        resolvePublicAppUrl: () => 'http://localhost:3000',
      };
    }
    if (request === '../services/logClient') {
      return { sendLog: () => {} };
    }
    if (request === '../services/minioClient') {
      return {
        uploadJournalMedia: async () => ({}),
        getJournalMediaStream: async () => null,
        deleteJournalMedia: async (key) => {
          deletedMediaKeys.push(key);
          if (options.onDeleteMedia) options.onDeleteMedia(key);
        },
        listUserJournalMedia:
          options.listUserJournalMedia || (async () => []),
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return {
      ctrl: require('../src/controllers/journalController'),
      deletedMediaKeys,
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

test('Cover Editor API: rejects Base64 data:image URIs in updateNotebookCover (400)', async () => {
  const mockConn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql, params) => {
      if (sql.includes('SELECT id, cor_capa, capa_json FROM cadernos')) {
        return [[{ id: 10, cor_capa: 'marrom', capa_json: null }]];
      }
      return [[]];
    },
  };
  const { ctrl } = loadJournalController({
    query: async () => [[]],
    getConnection: async () => mockConn,
  });

  const res = createMockRes();
  await ctrl.updateNotebookCover(
    {
      usuarioId: 42,
      params: { clientId: 'caderno-1' },
      body: {
        capa: {
          version: 1,
          backgroundColorId: 'marrom',
          elements: [
            {
              id: 'img-1',
              kind: 'image',
              objectKey: '',
              url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
              x: 40,
              y: 60,
              width: 150,
              height: 150,
              rotation: 0,
              zIndex: 1,
            },
          ],
        },
      },
    },
    res
  );

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /Base64/i);
});

test('Cover Editor API: rejects foreign-user objectKey and foreign media URL (400)', async () => {
  const mockConn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql) => {
      if (sql.includes('SELECT id, cor_capa, capa_json FROM cadernos')) {
        return [[{ id: 10, cor_capa: 'verde', capa_json: null }]];
      }
      return [[]];
    },
  };
  const { ctrl } = loadJournalController({
    query: async () => [[]],
    getConnection: async () => mockConn,
  });

  const res = createMockRes();
  await ctrl.updateNotebookCover(
    {
      usuarioId: 42,
      params: { clientId: 'caderno-1' },
      body: {
        capa: {
          version: 1,
          backgroundColorId: 'verde',
          elements: [
            {
              id: 'img-foreign',
              kind: 'image',
              objectKey: 'journal/999/caderno-other/secret.jpg',
              url: '/api/journal/media/999/caderno-other/secret.jpg',
              x: 40,
              y: 60,
              width: 150,
              height: 150,
              rotation: 0,
              zIndex: 1,
            },
          ],
        },
      },
    },
    res
  );

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /another account|does not belong/i);
});

test('Cover Editor API: ownership isolation blocks User A from updating User B cover (404)', async () => {
  let updateCalled = false;
  const mockConn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql) => {
      if (sql.includes('SELECT id, cor_capa, capa_json FROM cadernos')) {
        // User A owns nothing with User B's clientId
        return [[]];
      }
      if (sql.includes('UPDATE cadernos')) {
        updateCalled = true;
      }
      return [[]];
    },
  };
  const { ctrl } = loadJournalController({
    query: async () => [[]],
    getConnection: async () => mockConn,
  });

  const res = createMockRes();
  await ctrl.updateNotebookCover(
    {
      usuarioId: 101,
      params: { clientId: 'user-b-journal' },
      body: {
        capa: { version: 1, backgroundColorId: 'vinho', elements: [] },
      },
    },
    res
  );

  assert.equal(res.statusCode, 404);
  assert.equal(updateCalled, false);
});

test('Cover Editor API: listNotebooks handles legacy NULL capa_json gracefully', async () => {
  const { ctrl } = loadJournalController({
    query: async () => [
      [
        {
          id: 5,
          client_id: 'legacy-vol',
          nome: 'Old Letters',
          cor_capa: 'vinho',
          paginas_json: JSON.stringify([{ id: 'p1', titulo: 'Hi', conteudo: 'Note' }]),
          capa_json: null,
          criado_em: '2026-01-01T00:00:00.000Z',
          atualizado_em: '2026-01-02T00:00:00.000Z',
        },
      ],
    ],
  });

  const res = createMockRes();
  await ctrl.listNotebooks({ usuarioId: 7 }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.notebooks.length, 1);
  assert.equal(res.body.notebooks[0].id, 'legacy-vol');
  assert.equal(res.body.notebooks[0].capa, null);
});

test('Cover Editor API: upsertNotebook without capa preserves existing capa_json and cover media keys', async () => {
  const savedCover = {
    version: 1,
    backgroundColorId: 'preto',
    elements: [
      {
        id: 'cover-img-1',
        kind: 'image',
        objectKey: 'journal/7/vol-1/cover-pic.png',
        url: '/api/journal/media/7/vol-1/cover-pic.png',
        x: 60,
        y: 80,
        width: 180,
        height: 180,
        rotation: 0,
        zIndex: 1,
        style: 'plain',
      },
    ],
  };

  let updateSql = '';
  const mockConn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql) => {
      if (sql.includes('SELECT id, papel FROM usuarios')) {
        return [[{ id: 7, papel: 'premium' }]];
      }
      if (sql.includes('SELECT id, paginas_json, capa_json FROM cadernos')) {
        return [
          [
            {
              id: 11,
              paginas_json: JSON.stringify([
                {
                  id: 'p1',
                  attachments: [
                    { objectKey: 'journal/7/vol-1/old-page-pic.jpg', url: '/api/journal/media/7/vol-1/old-page-pic.jpg' },
                  ],
                },
              ]),
              capa_json: JSON.stringify(savedCover),
            },
          ],
        ];
      }
      if (sql.includes('UPDATE cadernos')) {
        updateSql = sql;
      }
      return [[]];
    },
  };

  const { ctrl, deletedMediaKeys } = loadJournalController({
    query: async (sql) => {
      if (sql.includes('SELECT paginas_json, capa_json FROM cadernos WHERE usuario_id = ?')) {
        return [
          [
            {
              paginas_json: JSON.stringify([]),
              capa_json: JSON.stringify(savedCover),
            },
          ],
        ];
      }
      return [[]];
    },
    getConnection: async () => mockConn,
  });

  const res = createMockRes();
  await ctrl.upsertNotebook(
    {
      usuarioId: 7,
      usuarioPapel: 'premium',
      params: { clientId: 'vol-1' },
      body: {
        nome: 'Updated Title',
        corCapa: 'preto',
        paginas: [{ id: 'p1', titulo: 'Today', conteudo: 'New line' }],
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(updateSql.includes('capa_json = ?'), false, 'Should not overwrite capa_json when capa omitted');
  assert.equal(res.body.capa.elements.length, 1);
  assert.deepEqual(deletedMediaKeys, ['journal/7/vol-1/old-page-pic.jpg']);
  assert.equal(deletedMediaKeys.includes('journal/7/vol-1/cover-pic.png'), false);
});

test('Cover Editor API: removing cover image cleans up unreferenced cover objectKey cleanly', async () => {
  const prevCover = {
    version: 1,
    backgroundColorId: 'marrom',
    elements: [
      {
        id: 'cover-img-old',
        kind: 'image',
        objectKey: 'journal/7/vol-1/removed-cover.webp',
        url: '/api/journal/media/7/vol-1/removed-cover.webp',
        x: 50,
        y: 50,
        width: 140,
        height: 140,
        rotation: 0,
        zIndex: 1,
      },
    ],
  };

  let persistedCapa = JSON.stringify(prevCover);
  const mockConn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql, params) => {
      if (sql.includes('SELECT id, cor_capa, capa_json FROM cadernos')) {
        return [[{ id: 11, cor_capa: 'marrom', capa_json: persistedCapa }]];
      }
      if (sql.includes('UPDATE cadernos')) {
        persistedCapa = params[1];
      }
      return [[]];
    },
  };

  const { ctrl, deletedMediaKeys } = loadJournalController({
    query: async (sql) => {
      if (sql.includes('SELECT paginas_json, capa_json FROM cadernos WHERE usuario_id = ?')) {
        return [[{ paginas_json: '[]', capa_json: persistedCapa }]];
      }
      return [[]];
    },
    getConnection: async () => mockConn,
  });

  const res = createMockRes();
  await ctrl.updateNotebookCover(
    {
      usuarioId: 7,
      params: { clientId: 'vol-1' },
      body: {
        capa: {
          version: 1,
          backgroundColorId: 'verde',
          elements: [],
        },
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.corCapa, 'verde');
  assert.deepEqual(deletedMediaKeys, ['journal/7/vol-1/removed-cover.webp']);
});

test('Shelf view API: listNotebooks with view=shelf returns lightweight cover/pageCount without paginas array', async () => {
  let executedSql = '';
  const { ctrl } = loadJournalController({
    query: async (sql) => {
      executedSql = sql;
      return [
        [
          {
            id: 9,
            client_id: 'shelf-vol-1',
            nome: 'Winter Notes',
            cor_capa: 'vinho',
            capa_json: JSON.stringify({
              version: 1,
              backgroundColorId: 'vinho',
              elements: [
                {
                  id: 't1',
                  kind: 'text',
                  text: 'Winter',
                  x: 80,
                  y: 120,
                  width: 240,
                  height: 60,
                  rotation: 0,
                  zIndex: 1,
                },
              ],
            }),
            page_count: 4,
            criado_em: '2026-02-01T00:00:00.000Z',
            atualizado_em: '2026-02-05T00:00:00.000Z',
          },
        ],
      ];
    },
  });

  const res = createMockRes();
  await ctrl.listNotebooks({ usuarioId: 12, query: { view: 'shelf' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(executedSql.includes('JSON_LENGTH'), true);
  assert.equal(res.body.notebooks.length, 1);
  assert.equal(res.body.notebooks[0].id, 'shelf-vol-1');
  assert.equal(res.body.notebooks[0].pageCount, 4);
  assert.equal('paginas' in res.body.notebooks[0], false, 'Should omit page body payloads in shelf view');
  assert.equal(res.body.notebooks[0].capa.elements[0].text, 'Winter');
});

test('Shelf rename API: renameNotebookTitle updates owned journal and blocks cross-user/blank renames', async () => {
  const { ctrl } = loadJournalController({
    query: async (sql, params) => {
      if (sql.includes('UPDATE cadernos') && params[1] === 7 && params[2] === 'vol-7') {
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 0 }];
    },
  });

  const blankRes = createMockRes();
  await ctrl.renameNotebookTitle(
    { usuarioId: 7, params: { clientId: 'vol-7' }, body: { nome: '   ' } },
    blankRes
  );
  assert.equal(blankRes.statusCode, 400);

  const foreignRes = createMockRes();
  await ctrl.renameNotebookTitle(
    { usuarioId: 99, params: { clientId: 'vol-7' }, body: { nome: 'Stolen Title' } },
    foreignRes
  );
  assert.equal(foreignRes.statusCode, 404);

  const okRes = createMockRes();
  await ctrl.renameNotebookTitle(
    { usuarioId: 7, params: { clientId: 'vol-7' }, body: { nome: 'Renamed Leather Diary' } },
    okRes
  );
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.body.nome, 'Renamed Leather Diary');
});

test('User media API: listJournalMedia scopes strictly to authenticated user and returns empty cleanly on MinIO failure', async () => {
  let requestedUid = null;
  const { ctrl } = loadJournalController(
    { query: async () => [[]] },
    {
      listUserJournalMedia: async (uid) => {
        requestedUid = uid;
        return [
          {
            objectKey: `journal/${uid}/caderno-1/photo.png`,
            url: `/api/journal/media/${uid}/caderno-1/photo.png`,
            fileName: 'photo.png',
          },
        ];
      },
    }
  );

  const unauthRes = createMockRes();
  await ctrl.listJournalMedia({}, unauthRes);
  assert.equal(unauthRes.statusCode, 401);

  const okRes = createMockRes();
  await ctrl.listJournalMedia({ usuarioId: 19 }, okRes);
  assert.equal(okRes.statusCode, 200);
  assert.equal(requestedUid, 19);
  assert.equal(okRes.body.items.length, 1);
  assert.equal(okRes.body.items[0].objectKey, 'journal/19/caderno-1/photo.png');

  const { ctrl: errCtrl } = loadJournalController(
    { query: async () => [[]] },
    {
      listUserJournalMedia: async () => {
        throw new Error('MinIO unreachable');
      },
    }
  );
  const fallbackRes = createMockRes();
  await errCtrl.listJournalMedia({ usuarioId: 19 }, fallbackRes);
  assert.equal(fallbackRes.statusCode, 200);
  assert.deepEqual(fallbackRes.body.items, []);
});

test('Collection layout API: listNotebooks with view=shelf parses collectionLayout and defaults missing to null', async () => {
  const { ctrl } = loadJournalController({
    query: async () => [
      [
        {
          id: 1,
          client_id: 'vol-with-layout',
          nome: 'Autumn Diary',
          cor_capa: 'verde',
          capa_json: null,
          collection_layout_json: JSON.stringify({
            journalId: 'vol-with-layout',
            x: 0.42,
            y: 0.61,
            rotation: -14.5,
            orientation: 'vertical',
            scale: 1.02,
            zIndex: 4,
          }),
          page_count: 2,
          criado_em: '2026-03-01T00:00:00.000Z',
          atualizado_em: '2026-03-02T00:00:00.000Z',
        },
        {
          id: 2,
          client_id: 'vol-legacy',
          nome: 'Legacy Diary',
          cor_capa: 'marrom',
          capa_json: null,
          collection_layout_json: null,
          page_count: 0,
          criado_em: '2026-03-03T00:00:00.000Z',
          atualizado_em: '2026-03-03T00:00:00.000Z',
        },
      ],
    ],
  });

  const res = createMockRes();
  await ctrl.listNotebooks({ usuarioId: 15, query: { view: 'shelf' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.notebooks.length, 2);
  assert.deepEqual(res.body.notebooks[0].collectionLayout, {
    journalId: 'vol-with-layout',
    x: 0.42,
    y: 0.61,
    rotation: -14.5,
    orientation: 'vertical',
    scale: 1.02,
    zIndex: 4,
  });
  assert.equal(res.body.notebooks[1].collectionLayout, null);
});

test('Collection layout API: saveCollectionLayouts enforces auth, validation, and user ownership', async () => {
  const recordedQueries = [];
  const mockConn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql, params) => {
      recordedQueries.push({ sql, params });
      return [{ affectedRows: params[1] === 21 ? 1 : 0 }];
    },
  };
  const { ctrl } = loadJournalController({
    query: async () => [[]],
    getConnection: async () => mockConn,
  });

  const unauthRes = createMockRes();
  await ctrl.saveCollectionLayouts({ body: { layouts: {} } }, unauthRes);
  assert.equal(unauthRes.statusCode, 401);

  const badPayloadRes = createMockRes();
  await ctrl.saveCollectionLayouts(
    {
      usuarioId: 21,
      body: {
        layouts: {
          'vol-1': { x: 'bad', y: 0.5, rotation: 10, orientation: 'vertical', scale: 1, zIndex: 1 },
        },
      },
    },
    badPayloadRes
  );
  assert.equal(badPayloadRes.statusCode, 400);

  const okRes = createMockRes();
  await ctrl.saveCollectionLayouts(
    {
      usuarioId: 21,
      body: {
        layouts: {
          'vol-1': {
            journalId: 'vol-1',
            x: 0.28,
            y: 0.48,
            rotation: -84.2,
            orientation: 'horizontal',
            scale: 0.98,
            zIndex: 3,
          },
        },
      },
    },
    okRes
  );
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.body.updatedCount, 1);
  assert.equal(recordedQueries.length, 1);
  const persistedLayout = JSON.parse(recordedQueries[0].params[0]);
  assert.equal(persistedLayout.orientation, 'vertical');
  assert.ok(persistedLayout.rotation < 0 && Math.abs(persistedLayout.rotation) <= 16);
  assert.equal(recordedQueries[0].params[1], 21);
  assert.equal(recordedQueries[0].params[2], 'vol-1');
  assert.equal(recordedQueries[0].sql.includes('WHERE usuario_id = ? AND client_id = ?'), true);
});
