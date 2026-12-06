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

function transpileTs(relPath, customRequire) {
  const sourcePath = path.join(frontendDir, relPath);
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
  fn(mod.exports, customRequire, mod);
  return mod.exports;
}

function loadSessionModule() {
  const jsonPath = path.join(frontendDir, "src", "data", "prompts.json");
  const jsonData = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

  const promptsMod = transpileTs("src/lib/prompts.ts", (specifier) => {
    if (specifier === "../data/prompts.json") return jsonData;
    return require(specifier);
  });

  const sessionMod = transpileTs("src/lib/journal-inspiration-session.ts", (specifier) => {
    if (specifier === "@/lib/prompts") return promptsMod;
    return require(specifier);
  });

  return { promptsMod, sessionMod };
}

function createMemorySessionStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    get length() {
      return map.size;
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test("Custom prompt normalization & length validation enforce card-calibrated limit (140 chars)", () => {
  const { sessionMod } = loadSessionModule();

  assert.equal(sessionMod.CUSTOM_PROMPT_MAX_LENGTH, 140);

  // Rejects empty and whitespace-only prompts
  for (const blank of ["", "   ", "\n\t  \n"]) {
    const res = sessionMod.validateCustomPromptText(blank);
    assert.equal(res.valid, false);
    assert.ok(res.error);
  }

  // Normalizes excessive whitespace and trims ends
  const messy = "   What   quiet   detail\n\tdid I almost miss   today?   ";
  const ok = sessionMod.validateCustomPromptText(messy);
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, "What quiet detail did I almost miss today?");

  // Enforces maximum length cleanly
  const tooLong = "x".repeat(200);
  const capped = sessionMod.validateCustomPromptText(tooLong);
  assert.equal(capped.valid, true);
  assert.equal(capped.normalized.length, 140);
});

test("Temporary sessionStorage persists custom & random prompts plus collapsed card state across reloads", () => {
  const { promptsMod, sessionMod } = loadSessionModule();
  const storage = createMemorySessionStorage();

  // Save custom prompt
  sessionMod.saveInspirationSessionState(
    42,
    "nb-1",
    false,
    { activePrompt: { kind: "custom", text: "What felt true this morning?" }, isHidden: false },
    storage
  );

  let loaded = sessionMod.loadInspirationSessionState(42, "nb-1", false, storage);
  assert.deepEqual(loaded, {
    activePrompt: { kind: "custom", text: "What felt true this morning?" },
    isHidden: false,
  });

  // Hide card via upper-right arrow: preserves active custom prompt across reload
  sessionMod.saveInspirationSessionState(
    42,
    "nb-1",
    false,
    { activePrompt: { kind: "custom", text: "What felt true this morning?" }, isHidden: true },
    storage
  );
  loaded = sessionMod.loadInspirationSessionState(42, "nb-1", false, storage);
  assert.deepEqual(loaded, {
    activePrompt: { kind: "custom", text: "What felt true this morning?" },
    isHidden: true,
  });

  // Switch to random prompt backed by prompts.json
  const randomPrompt = promptsMod.getRandomPrompt([]);
  sessionMod.saveInspirationSessionState(
    42,
    "nb-1",
    false,
    { activePrompt: { kind: "random", prompt: randomPrompt }, isHidden: false },
    storage
  );
  loaded = sessionMod.loadInspirationSessionState(42, "nb-1", false, storage);
  assert.equal(loaded.activePrompt?.kind, "random");
  assert.equal(loaded.activePrompt?.prompt.id, randomPrompt.id);
  assert.equal(loaded.activePrompt?.prompt.prompt, randomPrompt.prompt);

  // Clear ("No Prompt") removes temporary key cleanly
  sessionMod.clearInspirationSessionState(42, "nb-1", false, storage);
  loaded = sessionMod.loadInspirationSessionState(42, "nb-1", false, storage);
  assert.deepEqual(loaded, { activePrompt: null, isHidden: false });
  assert.equal(storage.length, 0);
});

test("Storage isolation keeps users, journals, and guest sessions completely separate", () => {
  const { sessionMod } = loadSessionModule();
  const storage = createMemorySessionStorage();

  sessionMod.saveInspirationSessionState(
    1,
    "nb-a",
    false,
    { activePrompt: { kind: "custom", text: "Alice Journal A" }, isHidden: false },
    storage
  );
  sessionMod.saveInspirationSessionState(
    1,
    "nb-b",
    false,
    { activePrompt: { kind: "custom", text: "Alice Journal B" }, isHidden: false },
    storage
  );
  sessionMod.saveInspirationSessionState(
    2,
    "nb-a",
    false,
    { activePrompt: { kind: "custom", text: "Bob Journal A" }, isHidden: false },
    storage
  );
  sessionMod.saveInspirationSessionState(
    null,
    "guest-preview-journal",
    true,
    { activePrompt: { kind: "custom", text: "Guest Session Note" }, isHidden: false },
    storage
  );

  assert.equal(
    sessionMod.loadInspirationSessionState(1, "nb-a", false, storage).activePrompt?.text,
    "Alice Journal A"
  );
  assert.equal(
    sessionMod.loadInspirationSessionState(1, "nb-b", false, storage).activePrompt?.text,
    "Alice Journal B"
  );
  assert.equal(
    sessionMod.loadInspirationSessionState(2, "nb-a", false, storage).activePrompt?.text,
    "Bob Journal A"
  );
  assert.equal(
    sessionMod.loadInspirationSessionState(null, "guest-preview-journal", true, storage).activePrompt?.text,
    "Guest Session Note"
  );

  // Guest cleanup removes only guest keys
  sessionMod.clearGuestInspirationSessionStorage(storage);
  assert.equal(
    sessionMod.loadInspirationSessionState(null, "guest-preview-journal", true, storage).activePrompt,
    null
  );
  assert.equal(
    sessionMod.loadInspirationSessionState(1, "nb-a", false, storage).activePrompt?.text,
    "Alice Journal A"
  );

  // Logout full sweep removes all temporary inspiration keys
  sessionMod.clearAllInspirationSessionStorage(storage);
  assert.equal(storage.length, 0);
});
