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

function transpileTsFile(relPath, customRequire) {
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
  fn(mod.exports, customRequire || require, mod);
  return mod.exports;
}

function loadRichTextModule() {
  const layoutMod = transpileTsFile("src/lib/journal-page-layout.ts");
  const customRequire = (specifier) => {
    if (specifier === "@/lib/journal-page-layout") return layoutMod;
    return require(specifier);
  };
  return transpileTsFile("src/lib/journal-rich-text.ts", customRequire);
}

test("resolvePageRuns falls back cleanly for legacy plain-text pages and preserves valid mixed runs", () => {
  const mod = loadRichTextModule();

  const legacy = mod.resolvePageRuns("Dear diary,\r\ntoday was calm.", undefined, "garamond");
  assert.deepEqual(legacy, [
    { text: "Dear diary,\ntoday was calm.", fontId: "garamond" },
  ]);

  const mixed = mod.resolvePageRuns(
    "Hello world",
    [
      { text: "Hello ", fontId: "caveat" },
      { text: "world", fontId: "typewriter" },
    ],
    "caveat"
  );
  assert.deepEqual(mixed, [
    { text: "Hello ", fontId: "caveat" },
    { text: "world", fontId: "typewriter" },
  ]);

  const mismatched = mod.resolvePageRuns(
    "Updated text",
    [{ text: "Stale text", fontId: "typewriter" }],
    "cormorant"
  );
  assert.deepEqual(mismatched, [{ text: "Updated text", fontId: "cormorant" }]);
});

test("applyTextEditToRuns assigns active typing font only to newly typed characters", () => {
  const mod = loadRichTextModule();

  let runs = mod.applyTextEditToRuns([], 0, 0, "First paragraph.", "caveat");
  assert.deepEqual(runs, [{ text: "First paragraph.", fontId: "caveat" }]);

  // User switches typing font to typewriter without selecting text and keeps typing
  runs = mod.applyTextEditToRuns(runs, 16, 16, "\nSecond line.", "typewriter");
  assert.deepEqual(runs, [
    { text: "First paragraph.", fontId: "caveat" },
    { text: "\nSecond line.", fontId: "typewriter" },
  ]);

  // Insert in middle of Font A using Font C
  runs = mod.applyTextEditToRuns(runs, 6, 6, "quiet ", "garamond");
  assert.deepEqual(runs, [
    { text: "First ", fontId: "caveat" },
    { text: "quiet ", fontId: "garamond" },
    { text: "paragraph.", fontId: "caveat" },
    { text: "\nSecond line.", fontId: "typewriter" },
  ]);

  // Delete inserted word -> adjacent caveat runs merge cleanly
  runs = mod.applyTextEditToRuns(runs, 6, 12, "", "garamond");
  assert.deepEqual(runs, [
    { text: "First paragraph.", fontId: "caveat" },
    { text: "\nSecond line.", fontId: "typewriter" },
  ]);
});

test("diffAndApplyTextEditToRuns preserves run boundaries on IME/mobile edits", () => {
  const mod = loadRichTextModule();
  const prevRuns = [
    { text: "Morning ", fontId: "caveat" },
    { text: "notes", fontId: "cormorant" },
  ];
  const nextRuns = mod.diffAndApplyTextEditToRuns(
    prevRuns,
    "Morning notes",
    "Morning field notes",
    "typewriter",
    14
  );
  assert.deepEqual(nextRuns, [
    { text: "Morning ", fontId: "caveat" },
    { text: "field ", fontId: "typewriter" },
    { text: "notes", fontId: "cormorant" },
  ]);
});

test("applyFontToRange formats single words, paragraphs, or full selections without altering unselected text", () => {
  const mod = loadRichTextModule();
  const initial = [
    { text: "First line here.\nSecond line here.", fontId: "caveat" },
  ];

  // Collapsed selection does nothing
  const noop = mod.applyFontToRange(initial, 5, 5, "typewriter");
  assert.deepEqual(noop, initial);

  // Format a single word ("line" in first line: indices 6..10)
  const wordFormatted = mod.applyFontToRange(initial, 6, 10, "typewriter");
  assert.deepEqual(wordFormatted, [
    { text: "First ", fontId: "caveat" },
    { text: "line", fontId: "typewriter" },
    { text: " here.\nSecond line here.", fontId: "caveat" },
  ]);

  // Format second paragraph (indices 17..34)
  const paraFormatted = mod.applyFontToRange(wordFormatted, 17, 34, "garamond");
  assert.deepEqual(paraFormatted, [
    { text: "First ", fontId: "caveat" },
    { text: "line", fontId: "typewriter" },
    { text: " here.\n", fontId: "caveat" },
    { text: "Second line here.", fontId: "garamond" },
  ]);

  // Select all and apply Cormorant
  const totalLen = mod.runsToPlainText(paraFormatted).length;
  const allFormatted = mod.applyFontToRange(paraFormatted, 0, totalLen, "cormorant");
  assert.deepEqual(allFormatted, [
    { text: "First line here.\nSecond line here.", fontId: "cormorant" },
  ]);
});

test("getSelectionFontState accurately identifies single font vs mixed formatting", () => {
  const mod = loadRichTextModule();
  const runs = [
    { text: "Alpha ", fontId: "caveat" },
    { text: "Beta ", fontId: "typewriter" },
    { text: "Gamma", fontId: "garamond" },
  ];

  // Collapsed caret after "Beta " inspects preceding character
  assert.deepEqual(mod.getSelectionFontState(runs, 11, 11, "caveat"), {
    fontId: "typewriter",
    isMixed: false,
  });

  // Selection within single font run
  assert.deepEqual(mod.getSelectionFontState(runs, 6, 10, "caveat"), {
    fontId: "typewriter",
    isMixed: false,
  });

  // Selection spanning multiple fonts -> mixed
  assert.deepEqual(mod.getSelectionFontState(runs, 3, 9, "caveat"), {
    fontId: null,
    isMixed: true,
  });
});

test("normalizeRichRunsForStorage trims trailing empty lines in lockstep with plain text", () => {
  const mod = loadRichTextModule();
  const runs = [
    { text: "Line one\n", fontId: "caveat" },
    { text: "Line two\n   \n", fontId: "garamond" },
  ];
  const normalized = mod.normalizeRichRunsForStorage(runs, "caveat");
  assert.equal(normalized.conteudo, "Line one\nLine two");
  assert.deepEqual(normalized.richRuns, [
    { text: "Line one\n", fontId: "caveat" },
    { text: "Line two", fontId: "garamond" },
  ]);

  const emptyNorm = mod.normalizeRichRunsForStorage(
    [{ text: "   \n  \n", fontId: "typewriter" }],
    "caveat"
  );
  assert.equal(emptyNorm.conteudo, "");
  assert.equal(emptyNorm.richRuns, undefined);
});
