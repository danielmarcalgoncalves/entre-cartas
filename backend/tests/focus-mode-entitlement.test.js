const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadJournalControllerWithEntitlement(mockEntitlementImpl) {
  const originalLoad = Module._load;
  const controllerPath = require.resolve('../src/controllers/journalController');
  delete require.cache[controllerPath];

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '../config/database') {
      return { pool: { query: async () => [[]], getConnection: async () => ({}) } };
    }
    if (request === '../utils/entitlement') {
      return {
        evaluateUserEntitlement: mockEntitlementImpl,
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
        deleteJournalMedia: async () => {},
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return require('../src/controllers/journalController');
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

test('Focus Mode access denies unauthenticated caller with 401', async () => {
  const ctrl = loadJournalControllerWithEntitlement(async () => null);
  const res = createMockRes();
  await ctrl.checkFocusModeAccess({}, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.allowed, false);
  assert.equal(res.body.code, 'AUTH_REQUIRED');
});

test('Focus Mode access denies Free user with 403 PREMIUM_REQUIRED', async () => {
  const ctrl = loadJournalControllerWithEntitlement(async () => ({
    usuarioId: 42,
    plan: 'Free',
    papel: 'usuario',
    isPro: false,
    isAdmin: false,
  }));
  const res = createMockRes();
  await ctrl.checkFocusModeAccess({ usuarioId: 42 }, res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.allowed, false);
  assert.equal(res.body.code, 'PREMIUM_REQUIRED');
  assert.equal(res.body.upgradeDestination, '/clube-pro');
});

test('Focus Mode access allows active Premium subscriber with 200', async () => {
  const ctrl = loadJournalControllerWithEntitlement(async () => ({
    usuarioId: 77,
    plan: 'Pro',
    papel: 'premium',
    isPro: true,
    isAdmin: false,
  }));
  const res = createMockRes();
  await ctrl.checkFocusModeAccess({ usuarioId: 77 }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.allowed, true);
  assert.equal(res.body.isPro, true);
  assert.equal('isAdmin' in res.body, false);
});

test('Focus Mode access allows authorized Admin without exposing admin flags', async () => {
  const ctrl = loadJournalControllerWithEntitlement(async () => ({
    usuarioId: 1,
    plan: 'Admin',
    papel: 'admin',
    isPro: true,
    isAdmin: true,
  }));
  const res = createMockRes();
  await ctrl.checkFocusModeAccess({ usuarioId: 1 }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.allowed, true);
  assert.equal(res.body.isPro, true);
  assert.equal('isAdmin' in res.body, false);
});
