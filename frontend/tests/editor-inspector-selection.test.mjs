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

function transpileTsFile(relPath) {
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
  fn(mod.exports, require, mod);
  return mod.exports;
}

const selMod = transpileTsFile("src/lib/editor-inspector-selection.ts");
const {
  createEmptyInspectorSelection,
  selectCanvasElement,
  dismissCanvasSelection,
  reconcileInspectorSelection,
  clearInspectorSelection,
} = selMod;

test("Selecting Element A activates both canvasSelected and inspectorTarget", () => {
  const initial = createEmptyInspectorSelection();
  assert.deepEqual(initial, { canvasSelected: null, inspectorTarget: null });

  const stickerA = { kind: "sticker", id: "stk_a" };
  const afterSelect = selectCanvasElement(stickerA);
  assert.deepEqual(afterSelect, {
    canvasSelected: stickerA,
    inspectorTarget: stickerA,
  });
});

test("Dismissing canvas selection (finishing edit / clicking blank background / Escape) retains Elements target", () => {
  const stickerA = { kind: "sticker", id: "stk_a" };
  const selected = selectCanvasElement(stickerA);

  const dismissed = dismissCanvasSelection(selected);
  assert.equal(dismissed.canvasSelected, null);
  assert.deepEqual(dismissed.inspectorTarget, stickerA);

  // Calling dismissCanvasSelection again is a referential no-op when already dismissed
  assert.equal(dismissCanvasSelection(dismissed), dismissed);
});

test("Switching to another tool and adding new stickers retains previous valid inspector selection until another element is clicked", () => {
  let state = selectCanvasElement("cover-stk-a");

  // Simulate adding Sticker B without calling selectCanvasElement
  const liveIds = new Set(["cover-stk-a", "cover-stk-b"]);
  state = reconcileInspectorSelection(state, (id) => liveIds.has(id));
  assert.equal(state.inspectorTarget, "cover-stk-a");
  assert.equal(state.canvasSelected, "cover-stk-a");

  // Clicking Sticker B explicitly switches inspector to Sticker B
  state = selectCanvasElement("cover-stk-b");
  assert.equal(state.inspectorTarget, "cover-stk-b");
  assert.equal(state.canvasSelected, "cover-stk-b");
});

test("Modifying properties of an inspected element preserves inspectorTarget by stable ID", () => {
  const initial = dismissCanvasSelection(selectCanvasElement({ kind: "text", id: "jtxt-1" }));
  const livePageTextIds = new Set(["jtxt-1", "jtxt-2"]);

  const reconciled = reconcileInspectorSelection(initial, (ref) =>
    livePageTextIds.has(ref.id)
  );
  // Referential equality preserved when valid
  assert.equal(reconciled, initial);
  assert.equal(reconciled.inspectorTarget.id, "jtxt-1");
});

test("Deleting inspected element or switching to a page without that element clears stale references cleanly", () => {
  // Case 1: Deleted while active on canvas and inspector
  let state = selectCanvasElement({ kind: "sticker", id: "stk_deleted" });
  state = reconcileInspectorSelection(state, () => false);
  assert.deepEqual(state, { canvasSelected: null, inspectorTarget: null });

  // Case 2: Deleted while only retained in Elements inspector (canvasSelected was already null)
  let dismissedState = dismissCanvasSelection(selectCanvasElement("cover-img-old"));
  dismissedState = reconcileInspectorSelection(dismissedState, (id) => id === "cover-img-other");
  assert.deepEqual(dismissedState, { canvasSelected: null, inspectorTarget: null });

  // Case 3: Page/Journal change or editor reset clears everything immediately
  const cleared = clearInspectorSelection();
  assert.deepEqual(cleared, { canvasSelected: null, inspectorTarget: null });
});
