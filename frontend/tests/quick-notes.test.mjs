import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const ts = require(path.join(frontendDir, "node_modules", "typescript"));

function loadQuickNotesModule() {
  const sourcePath = path.join(frontendDir, "src", "lib", "quick-notes.ts");
  const sourceCode = fs.readFileSync(sourcePath, "utf8");
  const transpiled = ts.transpileModule(sourceCode, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = new Function("exports", "require", "module", transpiled.outputText);
  fn(mod.exports, require, mod);
  return mod.exports;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("debounces typing and persists once after inactivity", async () => {
  const { createQuickNotesSyncController } = loadQuickNotesModule();
  const savedPayloads = [];
  const statuses = [];

  const ctrl = createQuickNotesSyncController({
    saveFn: async (content) => {
      savedPayloads.push(content);
    },
    clearFn: async () => {},
    debounceMs: 30,
    onStatusChange: (s) => statuses.push(s.status),
  });

  ctrl.reset("");
  ctrl.setContent("First ");
  await sleep(10);
  ctrl.setContent("First line");
  await sleep(10);
  ctrl.setContent("First line\r\nSecond line");

  assert.equal(savedPayloads.length, 0);
  assert.equal(ctrl.hasPendingChanges(), true);

  await sleep(55);
  assert.deepEqual(savedPayloads, ["First line\nSecond line"]);
  assert.equal(ctrl.hasPendingChanges(), false);
  assert.equal(ctrl.getLastSavedContent(), "First line\nSecond line");
  assert.equal(statuses.at(-1), "saved");
  ctrl.dispose();
});

test("skips duplicate saves when text reverts to last saved value", async () => {
  const { createQuickNotesSyncController } = loadQuickNotesModule();
  const savedPayloads = [];

  const ctrl = createQuickNotesSyncController({
    saveFn: async (content) => {
      savedPayloads.push(content);
    },
    clearFn: async () => {},
    debounceMs: 25,
  });

  ctrl.reset("Keep me");
  ctrl.setContent("Keep me edited");
  ctrl.setContent("Keep me");

  await sleep(45);
  assert.equal(savedPayloads.length, 0);
  assert.equal(ctrl.hasPendingChanges(), false);
  ctrl.dispose();
});

test("serialized write queue prevents older request from overwriting newer edits", async () => {
  const { createQuickNotesSyncController } = loadQuickNotesModule();
  const savedOrder = [];
  let releaseFirstSave;

  const ctrl = createQuickNotesSyncController({
    saveFn: async (content) => {
      savedOrder.push(content);
      if (savedOrder.length === 1) {
        await new Promise((resolve) => {
          releaseFirstSave = resolve;
        });
      }
    },
    clearFn: async () => {},
    debounceMs: 15,
  });

  ctrl.reset("");
  ctrl.setContent("Version 1");
  await sleep(30); // Version 1 save is now in-flight

  ctrl.setContent("Version 2");
  releaseFirstSave();
  const flushed = await ctrl.flush();

  assert.equal(flushed, true);
  assert.deepEqual(savedOrder, ["Version 1", "Version 2"]);
  assert.equal(ctrl.getLastSavedContent(), "Version 2");
  ctrl.dispose();
});

test("preserves unsaved content on error and recovers on retry/flush", async () => {
  const { createQuickNotesSyncController } = loadQuickNotesModule();
  let failNext = true;
  const savedPayloads = [];
  const snapshots = [];

  const ctrl = createQuickNotesSyncController({
    saveFn: async (content) => {
      if (failNext) {
        failNext = false;
        throw new Error("Network offline");
      }
      savedPayloads.push(content);
    },
    clearFn: async () => {},
    debounceMs: 20,
    onStatusChange: (s) => snapshots.push(s),
  });

  ctrl.reset("");
  ctrl.setContent("Unsaved draft");
  const firstAttempt = await ctrl.flush();

  assert.equal(firstAttempt, false);
  assert.equal(ctrl.hasPendingChanges(), true);
  assert.equal(snapshots.at(-1).status, "error");
  assert.equal(snapshots.at(-1).errorMessage, "Network offline");

  const retryAttempt = await ctrl.retry();
  assert.equal(retryAttempt, true);
  assert.deepEqual(savedPayloads, ["Unsaved draft"]);
  assert.equal(ctrl.hasPendingChanges(), false);
  assert.equal(snapshots.at(-1).status, "saved");
  ctrl.dispose();
});

test("clearNow cancels pending autosave, clears server state, and resets clean", async () => {
  const { createQuickNotesSyncController } = loadQuickNotesModule();
  let clearCalls = 0;
  const savedPayloads = [];

  const ctrl = createQuickNotesSyncController({
    saveFn: async (content) => {
      savedPayloads.push(content);
    },
    clearFn: async () => {
      clearCalls += 1;
    },
    debounceMs: 40,
  });

  ctrl.reset("Old text");
  ctrl.setContent("Pending unsaved edit");
  const cleared = await ctrl.clearNow();
  await sleep(60);

  assert.equal(cleared, true);
  assert.equal(clearCalls, 1);
  assert.equal(savedPayloads.length, 0);
  assert.equal(ctrl.getLastSavedContent(), "");
  assert.equal(ctrl.hasPendingChanges(), false);
  ctrl.dispose();
});

test("reset isolates state across account switches", async () => {
  const { createQuickNotesSyncController } = loadQuickNotesModule();
  const savedPayloads = [];

  const ctrl = createQuickNotesSyncController({
    saveFn: async (content) => {
      savedPayloads.push(content);
    },
    clearFn: async () => {},
    debounceMs: 30,
  });

  ctrl.reset("User A note");
  ctrl.setContent("User A unsaved");
  // Account switches before debounce fires
  ctrl.reset("User B note");
  await sleep(50);

  assert.equal(savedPayloads.length, 0);
  assert.equal(ctrl.getLastSavedContent(), "User B note");
  assert.equal(ctrl.hasPendingChanges(), false);
  ctrl.dispose();
});
