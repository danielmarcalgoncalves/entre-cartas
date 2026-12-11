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

function loadTsModule(relativePath) {
  const sourcePath = path.join(frontendDir, relativePath);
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

function readSrc(relativePath) {
  return fs.readFileSync(path.join(frontendDir, relativePath), "utf8");
}

test("1. Sidebar submenu contains exact 6-item order and excludes Edit Cover", () => {
  const siteShellSrc = readSrc("src/components/SiteShell.tsx");

  const navStart = siteShellSrc.indexOf("const navItems: NavItem[] = [");
  const navEnd = siteShellSrc.indexOf("];", navStart);
  assert.ok(navStart !== -1 && navEnd !== -1, "navItems array must exist in SiteShell.tsx");

  const navSlice = siteShellSrc.slice(navStart, navEnd + 2);
  const labels = [...navSlice.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]);
  const hrefs = [...navSlice.matchAll(/href:\s*"([^"]+)"/g)].map((m) => m[1]);

  assert.deepEqual(labels, [
    "My Desk",
    "Journal",
    "Inspiration",
    "My Collection",
    "Liked Pages",
  ]);
  assert.deepEqual(hrefs, [
    "/my-desk",
    "/journal",
    "/discover",
    "/my-shelf",
    "/liked-pages",
  ]);

  assert.equal(navSlice.includes("/cover-editor"), false);
  assert.equal(siteShellSrc.includes("Edit Cover"), false);

  // Settings follows navItems inside <nav className="nav-links"> as the 6th item
  const navElementStart = siteShellSrc.indexOf('<nav className="nav-links"');
  const navElementEnd = siteShellSrc.indexOf("</nav>", navElementStart);
  const navElementSlice = siteShellSrc.slice(navElementStart, navElementEnd);
  assert.equal(navElementSlice.includes("/cover-editor"), false);
  assert.equal(navElementSlice.includes("Edit Cover"), false);
  const mapIdx = navElementSlice.indexOf("navItems.map");
  const settingsIdx = navElementSlice.indexOf("nav-settings-block");
  assert.ok(mapIdx !== -1 && settingsIdx !== -1 && mapIdx < settingsIdx);
  assert.ok(navElementSlice.includes("Settings"));

  // Mobile Journal navigation drawer mirrors the same submenu order
  const mobileSrc = readSrc("src/components/journal/MobileJournalOverlays.tsx");
  const mobileNavStart = mobileSrc.indexOf("const NAV_ITEMS = [");
  const mobileNavEnd = mobileSrc.indexOf("];", mobileNavStart);
  const mobileSlice = mobileSrc.slice(mobileNavStart, mobileNavEnd + 2);
  const mobileLabels = [...mobileSlice.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(mobileLabels, [
    "My Desk",
    "Journal",
    "Inspiration",
    "My Collection",
    "Liked Pages",
  ]);
});

test("2. Sidebar search bar and exclusively related unused code/styles are completely removed", () => {
  const siteShellSrc = readSrc("src/components/SiteShell.tsx");
  assert.equal(siteShellSrc.includes("header-search"), false);
  assert.equal(siteShellSrc.includes("searchInputRef"), false);
  assert.equal(siteShellSrc.includes('role="search"'), false);
  assert.equal(siteShellSrc.includes("search archive..."), false);
  assert.equal(siteShellSrc.includes("Search inspirations"), false);
  assert.equal(siteShellSrc.includes("useRouter"), false);

  // Sign Out navigation guard remains intact
  assert.ok(siteShellSrc.includes("guardJournalNavigation"));

  const globalsCss = readSrc("src/app/globals.css");
  assert.equal(globalsCss.includes(".header-search"), false);
});

test("3. Writing Mode places Edit Cover immediately below View and above Save Page", () => {
  const journalEditorSrc = readSrc("src/components/JournalEditor.tsx");
  const actionsStart = journalEditorSrc.indexOf('<div className="writing-wing-actions">');
  const actionsEnd = journalEditorSrc.indexOf("</aside>", actionsStart);
  assert.ok(actionsStart !== -1 && actionsEnd !== -1);

  const wingActions = journalEditorSrc.slice(actionsStart, actionsEnd);
  const viewIdx = wingActions.indexOf("handleViewJournal3D");
  const editCoverIdx = wingActions.indexOf("handleEditCover");
  const savePageIdx = wingActions.indexOf('salvarPagina("journalWritingMode"');

  assert.ok(viewIdx !== -1, "View button must exist in Writing Mode actions");
  assert.ok(editCoverIdx !== -1, "Edit Cover button must exist in Writing Mode actions");
  assert.ok(savePageIdx !== -1, "Save Page button must exist in Writing Mode actions");
  assert.ok(
    viewIdx < editCoverIdx && editCoverIdx < savePageIdx,
    "Vertical order must be View -> Edit Cover -> Save Page"
  );
  assert.ok(wingActions.includes("<span>View</span>"));
  assert.ok(wingActions.includes("<span>Edit Cover</span>"));
  assert.ok(wingActions.includes('SAVE PAGE'));
});

test("4. Edit Mode places Edit Cover immediately beside Paper in the horizontal toolbar", () => {
  const editSidebarSrc = readSrc("src/components/journal/edit-studio/JournalEditSidebar.tsx");
  const railStart = editSidebarSrc.indexOf('<div className="edit-icon-rail-list">');
  const railEnd = editSidebarSrc.indexOf("</div>", railStart);
  assert.ok(railStart !== -1 && railEnd !== -1);

  const railList = editSidebarSrc.slice(railStart, railEnd);
  const railItemsEnd = editSidebarSrc.indexOf("const RAIL_ITEMS:");
  const railItemsBlockEnd = editSidebarSrc.indexOf("];", railItemsEnd);
  const railItemsBlock = editSidebarSrc.slice(railItemsEnd, railItemsBlockEnd);
  const railIds = [...railItemsBlock.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(railIds, ["photos", "stickers", "text", "element", "paper"]);

  const mapEndIdx = railList.indexOf("})}");
  const editCoverBtnIdx = railList.indexOf("edit-rail-btn--edit-cover");
  assert.ok(mapEndIdx !== -1 && editCoverBtnIdx !== -1 && mapEndIdx < editCoverBtnIdx);
  assert.ok(railList.includes("onClick={onEditCover}"));
  assert.ok(railList.includes("<span>Edit Cover</span>") || railList.includes(">Edit Cover</span>"));

  // Must invoke onEditCover directly without switching to Paper tab
  const editCoverSlice = railList.slice(editCoverBtnIdx);
  assert.equal(editCoverSlice.includes("onSelectTab"), false);

  const journalEditorSrc = readSrc("src/components/JournalEditor.tsx");
  assert.ok(journalEditorSrc.includes("onEditCover={handleEditCover}"));
});

test("5. Cover Editor URL helpers preserve Journal ID, editor mode, and page context", () => {
  const {
    buildCoverEditorHref,
    buildJournalReturnHref,
    parseCoverEditorReturnMode,
    parseCoverEditorReturnPage,
  } = loadTsModule("src/lib/journal-cover-navigation.ts");

  assert.equal(
    buildCoverEditorHref({ notebookId: "nb-42", mode: "writing", pageIndex: 3 }),
    "/cover-editor?id=nb-42&from=journal&mode=writing&page=3"
  );
  assert.equal(
    buildCoverEditorHref({ notebookId: "nb-99", mode: "edit", pageIndex: 0 }),
    "/cover-editor?id=nb-99&from=journal&mode=edit&page=0"
  );
  assert.equal(
    buildCoverEditorHref({ notebookId: "", mode: "writing", pageIndex: -1 }),
    "/cover-editor?from=journal&mode=writing"
  );

  assert.equal(parseCoverEditorReturnMode("writing"), "writing");
  assert.equal(parseCoverEditorReturnMode("write"), "writing");
  assert.equal(parseCoverEditorReturnMode("edit"), "edit");
  assert.equal(parseCoverEditorReturnMode("other"), null);
  assert.equal(parseCoverEditorReturnMode(null), null);

  assert.equal(parseCoverEditorReturnPage("0"), 0);
  assert.equal(parseCoverEditorReturnPage("5"), 5);
  assert.equal(parseCoverEditorReturnPage("-2"), null);
  assert.equal(parseCoverEditorReturnPage("abc"), null);
  assert.equal(parseCoverEditorReturnPage(""), null);

  assert.equal(
    buildJournalReturnHref({
      from: "journal",
      notebookId: "nb-42",
      returnMode: "writing",
      returnPage: 3,
    }),
    "/journal?notebook=nb-42&mode=writing&page=3"
  );
  assert.equal(
    buildJournalReturnHref({
      from: "journal",
      notebookId: "nb-99",
      returnMode: "edit",
      returnPage: 0,
    }),
    "/journal?notebook=nb-99&mode=edit&page=0"
  );
  assert.equal(
    buildJournalReturnHref({ from: "my-collection", notebookId: "nb-42" }),
    "/my-shelf"
  );
  assert.equal(
    buildJournalReturnHref({ from: "my-shelf", notebookId: "nb-42" }),
    "/my-shelf"
  );
  assert.equal(
    buildJournalReturnHref({ from: "my-desk", notebookId: "nb-42" }),
    "/my-desk"
  );
  assert.equal(buildJournalReturnHref({}), "/my-desk");
});

test("6. Cover Editor route and Journal Editor guard preserve context and persistence", () => {
  const journalEditorSrc = readSrc("src/components/JournalEditor.tsx");
  const handleEditStart = journalEditorSrc.indexOf("const handleEditCover = useCallback");
  const handleEditEnd = journalEditorSrc.indexOf("]);", handleEditStart);
  const handleEditBody = journalEditorSrc.slice(handleEditStart, handleEditEnd);

  assert.ok(handleEditBody.includes("ACTIVE_NOTEBOOK_ID_KEY"));
  assert.ok(handleEditBody.includes("ACTIVE_NOTEBOOK_PAGE_KEY"));
  assert.ok(handleEditBody.includes("buildCoverEditorHref"));
  assert.ok(handleEditBody.includes("guardJournalNavigation"));

  // Initial URL load supports restoring both Writing Mode and Edit Mode
  assert.ok(journalEditorSrc.includes('else if (shouldApplyUrlNotebook && urlMode === "edit")'));
  assert.ok(journalEditorSrc.includes('setDesktopEditorMode("edit")'));

  const coverPageSrc = readSrc("src/app/cover-editor/page.tsx");
  assert.ok(coverPageSrc.includes("parseCoverEditorReturnMode"));
  assert.ok(coverPageSrc.includes("parseCoverEditorReturnPage"));
  assert.ok(coverPageSrc.includes("returnModeParam={returnMode}"));
  assert.ok(coverPageSrc.includes("returnPageParam={returnPage}"));

  const coverEditorSrc = readSrc("src/components/cover/JournalCoverEditor.tsx");
  assert.ok(coverEditorSrc.includes("buildJournalReturnHref"));
  assert.ok(coverEditorSrc.includes("api.journal.updateNotebookCover"));
  assert.ok(coverEditorSrc.includes("confirmResetOpen"));
});
