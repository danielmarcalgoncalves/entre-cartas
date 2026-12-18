import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(frontendDir, "..");
const require = createRequire(import.meta.url);
const ts = require(path.join(frontendDir, "node_modules", "typescript"));

function transpileTsFile(filePath, customRequire) {
  const sourceCode = fs.readFileSync(filePath, "utf8");
  const transpiled = ts.transpileModule(sourceCode, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const moduleObj = { exports: {} };
  const fn = new Function("exports", "require", "module", transpiled.outputText);
  fn(moduleObj.exports, customRequire, moduleObj);
  return moduleObj.exports;
}

function loadNextPageLib() {
  const layoutPath = path.join(frontendDir, "src", "lib", "journal-page-layout.ts");
  const nextPagePath = path.join(frontendDir, "src", "lib", "journal-next-page.ts");
  const layoutExports = transpileTsFile(layoutPath, require);
  return transpileTsFile(nextPagePath, (specifier) => {
    if (specifier === "./journal-page-layout") {
      return layoutExports;
    }
    return require(specifier);
  });
}

let seq = 0;
function makePage(overrides = {}) {
  seq += 1;
  return {
    id: `pag-test-${seq}`,
    titulo: "",
    conteudo: "",
    dataFormatada: "Dec 15, 2026",
    favoritado: false,
    criadoEm: "2026-12-15T12:00:00.000Z",
    ...overrides,
  };
}

test("resolveNextUnwrittenPage handles empty journals, blank trailing pages, occupied pages, and media/stickers", () => {
  const { resolveNextUnwrittenPage } = loadNextPageLib();
  let createdCount = 0;
  const createBlank = () => {
    createdCount += 1;
    return makePage({ id: `new-blank-${createdCount}` });
  };

  // Case C1: completely empty pages array creates 1 initial page at index 0
  createdCount = 0;
  const emptyRes = resolveNextUnwrittenPage([], createBlank);
  assert.equal(emptyRes.targetPageIndex, 0);
  assert.equal(emptyRes.pages.length, 1);
  assert.equal(emptyRes.createdNewPage, true);

  // Case C2: existing blank pages (including whitespace/newlines/zero-width/empty textBlock) -> opens page 0 without creating another
  createdCount = 0;
  const allBlankPages = [
    makePage({ conteudo: "   \n\n\t \u200B ", textBlocks: [{ text: "   \n " }] }),
    makePage({ conteudo: "" }),
  ];
  const blankRes = resolveNextUnwrittenPage(allBlankPages, createBlank);
  assert.equal(blankRes.targetPageIndex, 0);
  assert.equal(blankRes.pages.length, 2);
  assert.equal(blankRes.createdNewPage, false);
  assert.equal(createdCount, 0);

  // Case A: written page followed by an existing trailing blank page -> reuses trailing blank page without creating a duplicate
  createdCount = 0;
  const trailingBlankPages = [
    makePage({ conteudo: "Morning thoughts" }),
    makePage({ conteudo: "\n  \n" }),
  ];
  const caseARes = resolveNextUnwrittenPage(trailingBlankPages, createBlank);
  assert.equal(caseARes.targetPageIndex, 1);
  assert.equal(caseARes.pages.length, 2);
  assert.equal(caseARes.createdNewPage, false);
  assert.equal(createdCount, 0);

  // Case B: last page contains written text -> appends new blank page at end without touching written pages
  createdCount = 0;
  const occupiedTextPages = [
    makePage({ conteudo: "Page one" }),
    makePage({ conteudo: "Page two" }),
  ];
  const caseBRes = resolveNextUnwrittenPage(occupiedTextPages, createBlank);
  assert.equal(caseBRes.targetPageIndex, 2);
  assert.equal(caseBRes.pages.length, 3);
  assert.equal(caseBRes.createdNewPage, true);
  assert.equal(caseBRes.pages[0].conteudo, "Page one");
  assert.equal(caseBRes.pages[1].conteudo, "Page two");
  assert.equal(caseBRes.pages[2].conteudo, "");

  // Case D1: intermediate blank page before a later written page must NOT overwrite or jump behind the later written page
  createdCount = 0;
  const gapBeforeWritten = [
    makePage({ conteudo: "Entry 1" }),
    makePage({ conteudo: "   " }),
    makePage({ conteudo: "Entry 3" }),
  ];
  const caseD1Res = resolveNextUnwrittenPage(gapBeforeWritten, createBlank);
  assert.equal(caseD1Res.targetPageIndex, 3);
  assert.equal(caseD1Res.pages.length, 4);
  assert.equal(caseD1Res.createdNewPage, true);

  // Case D2: intermediate blank page + later written page + trailing blank page -> navigates to trailing blank at index 3
  createdCount = 0;
  const gapWithTrailing = [
    makePage({ conteudo: "Entry 1" }),
    makePage({ conteudo: "" }),
    makePage({ conteudo: "Entry 3" }),
    makePage({ conteudo: "" }),
  ];
  const caseD2Res = resolveNextUnwrittenPage(gapWithTrailing, createBlank);
  assert.equal(caseD2Res.targetPageIndex, 3);
  assert.equal(caseD2Res.pages.length, 4);
  assert.equal(caseD2Res.createdNewPage, false);

  // Photos, stickers, titles, and meaningful textBlocks count as occupied pages
  const photoOnly = [makePage({ attachments: [{ id: "att-1" }] })];
  assert.equal(resolveNextUnwrittenPage(photoOnly, createBlank).targetPageIndex, 1);

  const stickerOnly = [makePage({ stickers: [{ id: "stk-1" }] })];
  assert.equal(resolveNextUnwrittenPage(stickerOnly, createBlank).targetPageIndex, 1);

  const titleOnly = [makePage({ titulo: "Chapter I" })];
  assert.equal(resolveNextUnwrittenPage(titleOnly, createBlank).targetPageIndex, 1);

  const textBlockOnly = [makePage({ textBlocks: [{ text: "Note" }] })];
  assert.equal(resolveNextUnwrittenPage(textBlockOnly, createBlank).targetPageIndex, 1);
});

test("getCanonicalPageNumber computes 1-based sequential order independently of IDs and editor mode", () => {
  const { getCanonicalPageNumber } = loadNextPageLib();

  const pages = [
    makePage({ id: "pag-999" }),
    makePage({ id: "pag-102" }),
    makePage({ id: "pag-500" }),
  ];

  assert.equal(getCanonicalPageNumber(pages, 0), 1);
  assert.equal(getCanonicalPageNumber(pages, 1), 2);
  assert.equal(getCanonicalPageNumber(pages, 2), 3);

  // After removing page 1 (middle page), old page 3 becomes canonical page 2
  const afterDelete = [pages[0], pages[2]];
  assert.equal(getCanonicalPageNumber(afterDelete, 0), 1);
  assert.equal(getCanonicalPageNumber(afterDelete, 1), 2);

  // Boundary clamping
  assert.equal(getCanonicalPageNumber([], 0), 1);
  assert.equal(getCanonicalPageNumber(pages, -1), 1);
  assert.equal(getCanonicalPageNumber(pages, 99), 3);
  assert.equal(getCanonicalPageNumber(pages, Number.NaN), 1);
});

test("backend /api/time, journal selection wiring, and page number indicator integration invariants hold", () => {
  const serverJs = fs.readFileSync(path.join(repoRoot, "backend", "server.js"), "utf8");
  assert.match(serverJs, /app\.get\(['"]\/api\/time['"]/);
  assert.match(serverJs, /Cache-Control['"],\s*['"]no-store['"]/);
  assert.match(serverJs, /utcTimestamp:\s*now\.toISOString\(\)/);
  assert.match(serverJs, /utcDate:\s*now\.toISOString\(\)\.slice\(0,\s*10\)/);

  const apiTs = fs.readFileSync(path.join(frontendDir, "src", "services", "api.ts"), "utf8");
  assert.match(apiTs, /getUtcTime:/);
  assert.match(apiTs, /apiRequest\(['"]\/time['"]/);

  const dailyCardTsx = fs.readFileSync(
    path.join(frontendDir, "src", "components", "my-desk", "DailyPromptCard.tsx"),
    "utf8"
  );
  assert.match(dailyCardTsx, /JournalSelectionModal/);
  assert.match(dailyCardTsx, /GuestSavePromptModal/);
  assert.match(dailyCardTsx, /target:\s*["']next-blank["']/);
  assert.match(dailyCardTsx, /api\.time\.getUtcTime/);
  assert.match(dailyCardTsx, /scheduleNextUtcMidnightRefresh/);
  assert.match(dailyCardTsx, /timeZone:\s*["']UTC["']/);

  const galleryTsx = fs.readFileSync(
    path.join(frontendDir, "src", "components", "inspiration", "InspirationsGalleryPage.tsx"),
    "utf8"
  );
  assert.match(galleryTsx, /JournalSelectionModal/);
  assert.match(galleryTsx, /target:\s*["']next-blank["']/);

  const modalTsx = fs.readFileSync(
    path.join(frontendDir, "src", "components", "journal", "JournalSelectionModal.tsx"),
    "utf8"
  );
  assert.match(modalTsx, /loadUserNotebooks\(user\.id\)/);
  assert.match(modalTsx, /JournalCoverSurface/);
  assert.match(modalTsx, /\/cover-editor\?create=1&from=journal/);

  const editorTsx = fs.readFileSync(
    path.join(frontendDir, "src", "components", "JournalEditor.tsx"),
    "utf8"
  );
  assert.match(editorTsx, /resolveNextUnwrittenPage/);
  assert.match(editorTsx, /getCanonicalPageNumber/);
  assert.match(editorTsx, /urlTarget === ["']next-blank["']/);
  assert.match(editorTsx, /journal-sheet-page-number/);
  assert.match(editorTsx, /data-testid=["']journal-sheet-page-number["']/);
  assert.match(editorTsx, /data-paper-tone=/);

  const modesCss = fs.readFileSync(
    path.join(frontendDir, "src", "components", "journal", "journal-modes.css"),
    "utf8"
  );
  assert.match(modesCss, /\.journal-sheet-page-number\s*\{[\s\S]*pointer-events:\s*none;/);
  assert.match(modesCss, /\[data-paper-tone=["']dark["']\]\s*\.journal-sheet-page-number/);
});
