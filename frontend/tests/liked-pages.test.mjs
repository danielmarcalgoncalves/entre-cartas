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

test("1. reconcileLikedPages and extractLikedPagesFromNotebooks enforce user isolation, deduplication, and live order", () => {
  const {
    reconcileLikedPages,
    extractLikedPagesFromNotebooks,
  } = loadTsModule("src/lib/liked-pages.ts");

  const notebooks = [
    {
      id: "nb-user-1",
      nome: "Winter Letters",
      corCapa: "vinho",
      ownerId: 10,
      paginas: [
        { id: "p-1", titulo: "", conteudo: "Old", favoritado: false, criadoEm: "2026-10-01T10:00:00Z" },
        {
          id: "p-2",
          titulo: "Frost",
          conteudo: "Quiet morning",
          favoritado: true,
          likedAt: "2026-10-02T10:00:00Z",
          criadoEm: "2026-10-02T08:00:00Z",
        },
        {
          id: "p-3",
          titulo: "Snow",
          conteudo: "Evening walk",
          favoritado: true,
          likedAt: "2026-10-04T10:00:00Z",
          criadoEm: "2026-10-03T08:00:00Z",
        },
      ],
    },
    {
      id: "nb-user-2",
      nome: "Private Other Account",
      corCapa: "marrom",
      ownerId: 20,
      paginas: [
        {
          id: "p-secret",
          titulo: "Hidden",
          conteudo: "User 20 page",
          favoritado: true,
          likedAt: "2026-10-05T10:00:00Z",
          criadoEm: "2026-10-05T10:00:00Z",
        },
      ],
    },
  ];

  const user10Liked = extractLikedPagesFromNotebooks(notebooks, 10);
  assert.equal(user10Liked.length, 2);
  assert.equal(user10Liked[0].pageId, "p-3");
  assert.equal(user10Liked[0].pageNumber, 3);
  assert.equal(user10Liked[0].journalTitle, "Winter Letters");
  assert.equal(user10Liked[1].pageId, "p-2");
  assert.equal(user10Liked[1].pageNumber, 2);
  assert.equal(user10Liked.some((item) => item.pageId === "p-secret"), false);

  // Guest / unauthenticated receives nothing
  assert.equal(extractLikedPagesFromNotebooks(notebooks, null).length, 0);

  // Deduplicates identical journal+page pairs and drops unliked entries
  const reconciled = reconcileLikedPages([
    ...user10Liked,
    { ...user10Liked[0], id: "dup-attempt" },
    {
      id: "unliked",
      journalId: "nb-user-1",
      journalTitle: "Winter Letters",
      journalCoverColor: "vinho",
      pageId: "p-1",
      pageNumber: 1,
      pageIndex: 0,
      likedAt: null,
      page: notebooks[0].paginas[0],
    },
  ]);
  assert.equal(reconciled.length, 2);
});

test("2. buildLikedPageJournalHref and resolveTargetPageIndex target exact pageId in Writing Mode", () => {
  const { buildLikedPageJournalHref, resolveTargetPageIndex } = loadTsModule(
    "src/lib/liked-pages.ts"
  );

  const href = buildLikedPageJournalHref({
    journalId: "caderno-abc",
    pageId: "pag-xyz",
    pageIndex: 4,
  });
  const parsed = new URL(`https://example.test${href}`);
  assert.equal(parsed.pathname, "/journal");
  assert.equal(parsed.searchParams.get("notebook"), "caderno-abc");
  assert.equal(parsed.searchParams.get("pageId"), "pag-xyz");
  assert.equal(parsed.searchParams.get("page"), "4");
  assert.equal(parsed.searchParams.get("mode"), "writing");

  // Even when earlier pages were removed/inserted so index shifted, pageId finds exact page
  const shiftedPages = [{ id: "pag-other" }, { id: "pag-xyz" }, { id: "pag-end" }];
  assert.equal(
    resolveTargetPageIndex(shiftedPages, { pageId: "pag-xyz", pageIndex: 4 }),
    1
  );

  // Falls back safely when pageId absent or deleted
  assert.equal(resolveTargetPageIndex(shiftedPages, { pageId: null, pageIndex: 2 }), 2);
  assert.equal(resolveTargetPageIndex(shiftedPages, { pageId: "missing", pageIndex: 99 }), 0);
});

test("3. shouldTriggerLikeHeartAnimation fires only on authenticated persisted new Likes", () => {
  const { shouldTriggerLikeHeartAnimation } = loadTsModule("src/lib/liked-pages.ts");

  // Unliked -> liked & persisted while authenticated -> TRUE
  assert.equal(
    shouldTriggerLikeHeartAnimation({
      isAuthenticated: true,
      isGuestMode: false,
      previousLiked: false,
      nextLiked: true,
      persisted: true,
    }),
    true
  );

  // Unlike (liked -> unliked) -> FALSE
  assert.equal(
    shouldTriggerLikeHeartAnimation({
      isAuthenticated: true,
      isGuestMode: false,
      previousLiked: true,
      nextLiked: false,
      persisted: true,
    }),
    false
  );

  // API failure -> FALSE
  assert.equal(
    shouldTriggerLikeHeartAnimation({
      isAuthenticated: true,
      isGuestMode: false,
      previousLiked: false,
      nextLiked: true,
      persisted: false,
    }),
    false
  );

  // Guest Mode -> FALSE
  assert.equal(
    shouldTriggerLikeHeartAnimation({
      isAuthenticated: false,
      isGuestMode: true,
      previousLiked: false,
      nextLiked: true,
      persisted: true,
    }),
    false
  );
});

test("4. isIntentionalCarouselClick prevents drag gestures from opening previews", () => {
  const { isIntentionalCarouselClick } = loadTsModule("src/lib/liked-pages.ts");

  assert.equal(
    isIntentionalCarouselClick({ moved: true, nowMs: 1000, suppressUntilMs: 0 }),
    false
  );
  assert.equal(
    isIntentionalCarouselClick({ moved: false, nowMs: 1050, suppressUntilMs: 1200 }),
    false
  );
  assert.equal(
    isIntentionalCarouselClick({ moved: false, nowMs: 1200, suppressUntilMs: 1200 }),
    true
  );
});

test("5. Navigation, DepthCarousel, LikedPagesView, and JournalEditor integration invariants", () => {
  const siteShellSrc = readSrc("src/components/SiteShell.tsx");
  assert.ok(siteShellSrc.includes('href: "/liked-pages"'));
  assert.ok(siteShellSrc.includes('label: "Liked Pages"'));
  assert.ok(siteShellSrc.includes("is-liked-pages-heart-highlighted"));
  assert.ok(siteShellSrc.includes("is-liked-pages-heart-wiggle"));

  const globalsCss = readSrc("src/app/globals.css");
  assert.ok(globalsCss.includes("blLikedHeartWiggle"));
  assert.ok(globalsCss.includes(".is-liked-pages-heart-highlighted"));
  assert.ok(globalsCss.includes(".site-main.site-main--liked-pages"));

  const saveProviderSrc = readSrc("src/components/SaveDestinationProvider.tsx");
  assert.ok(saveProviderSrc.includes("triggerLikedPagesFeedback"));
  assert.ok(saveProviderSrc.includes("likedPagesReaction"));
  // Heart feedback must never force-open collapsed sidebar
  const likeFnStart = saveProviderSrc.indexOf("const triggerLikedPagesFeedback");
  const likeFnEnd = saveProviderSrc.indexOf("const showSaveErrorToast");
  const likeFnBody = saveProviderSrc.slice(likeFnStart, likeFnEnd);
  assert.equal(likeFnBody.includes("openSidebar"), false);

  const carouselSrc = readSrc("src/components/liked-pages/DepthCarousel.tsx");
  assert.equal(carouselSrc.includes("picsum.photos"), false);
  assert.ok(carouselSrc.includes("onItemClick"));
  assert.ok(carouselSrc.includes("isIntentionalCarouselClick"));
  assert.ok(carouselSrc.includes("gsap.to"));
  assert.ok(carouselSrc.includes("tweenRef.current?.kill()"));

  const viewSrc = readSrc("src/components/liked-pages/LikedPagesView.tsx");
  const viewCss = readSrc("src/components/liked-pages/liked-pages.css");
  assert.equal(viewSrc.includes("picsum.photos"), false);
  assert.ok(viewSrc.includes("Liked Pages"));
  assert.ok(viewSrc.includes("From: {selectedItem.journalTitle}"));
  assert.ok(viewSrc.includes("Page {selectedItem.pageNumber}"));
  assert.ok(viewSrc.includes("View in Journal"));
  assert.ok(viewSrc.includes("Remove Like"));
  assert.ok(viewSrc.includes("onClick={closePreview}"));
  assert.ok(viewSrc.includes("e.stopPropagation()"));
  assert.ok(viewSrc.includes('"Escape"'));
  assert.ok(viewSrc.includes("JournalUserPage") || viewSrc.includes("LikedPageSheetPreview"));
  assert.ok(viewCss.includes("backdrop-filter: blur(10px)"));
  assert.ok(viewCss.includes("--bl-liked-title-color: #b44c50"));
  assert.ok(viewCss.includes("--bl-liked-title-color: #7d2529"));

  const sheetPreviewSrc = readSrc("src/components/liked-pages/LikedPageSheetPreview.tsx");
  assert.ok(sheetPreviewSrc.includes("JournalUserPage"));
  assert.ok(sheetPreviewSrc.includes("CANONICAL_PAGE_WIDTH"));

  const editorSrc = readSrc("src/components/JournalEditor.tsx");
  assert.ok(editorSrc.includes("api.journal.setPageLike"));
  assert.ok(editorSrc.includes("triggerLikedPagesFeedback"));
  assert.ok(editorSrc.includes("resolveTargetPageIndex"));
  assert.ok(editorSrc.includes('params.get("pageId")'));
  assert.ok(editorSrc.includes('urlMode === "writing"'));
});

test("6. applyOptimisticPageLike and rollbackOptimisticPageLike update immediately and preserve all page content", () => {
  const { applyOptimisticPageLike, rollbackOptimisticPageLike } = loadTsModule(
    "src/lib/liked-pages.ts"
  );

  const originalPages = [
    {
      id: "page-keep",
      titulo: "Letter to October",
      conteudo: "The rain tapped softly against the pane.",
      conteudoHtml: "<p>The rain tapped softly against the pane.</p>",
      fotos: [{ id: "photo-1", url: "/uploads/leaf.jpg", x: 12, y: 24, w: 120, h: 90 }],
      stickers: [{ id: "st-1", stickerId: "wax-rose", x: 40, y: 80 }],
      estiloPapel: "linho",
      corTinta: "sepia",
      favoritado: false,
      criadoEm: "2026-10-10T10:00:00Z",
    },
    {
      id: "page-other",
      titulo: "Second entry",
      conteudo: "Unchanged sibling page",
      favoritado: true,
      likedAt: "2026-10-09T09:00:00Z",
    },
  ];

  // Instant Like transition (false -> true)
  const likedRes = applyOptimisticPageLike(
    originalPages,
    "page-keep",
    true,
    "2026-10-12T15:30:00.000Z"
  );
  assert.equal(likedRes.found, true);
  assert.equal(likedRes.previousLiked, false);
  assert.equal(likedRes.previousLikedAt, undefined);
  assert.equal(likedRes.nextPages[0].favoritado, true);
  assert.equal(likedRes.nextPages[0].likedAt, "2026-10-12T15:30:00.000Z");
  assert.equal(likedRes.nextPages[0].conteudo, originalPages[0].conteudo);
  assert.equal(likedRes.nextPages[0].conteudoHtml, originalPages[0].conteudoHtml);
  assert.deepEqual(likedRes.nextPages[0].fotos, originalPages[0].fotos);
  assert.deepEqual(likedRes.nextPages[0].stickers, originalPages[0].stickers);
  assert.equal(likedRes.nextPages[1].favoritado, true);

  // Rollback after API failure restores exact previous state without touching content
  const rolledBack = rollbackOptimisticPageLike(
    likedRes.nextPages,
    "page-keep",
    likedRes.previousLiked,
    likedRes.previousLikedAt
  );
  assert.equal(rolledBack[0].favoritado, false);
  assert.equal(rolledBack[0].likedAt, undefined);
  assert.equal(rolledBack[0].conteudo, originalPages[0].conteudo);
  assert.deepEqual(rolledBack[0].fotos, originalPages[0].fotos);
  assert.deepEqual(rolledBack[0].stickers, originalPages[0].stickers);

  // Instant Unlike preserves original page content while clearing Like metadata
  const unlikedRes = applyOptimisticPageLike(likedRes.nextPages, "page-keep", false);
  assert.equal(unlikedRes.previousLiked, true);
  assert.equal(unlikedRes.previousLikedAt, "2026-10-12T15:30:00.000Z");
  assert.equal(unlikedRes.nextPages[0].favoritado, false);
  assert.equal(unlikedRes.nextPages[0].likedAt, undefined);
  assert.equal(unlikedRes.nextPages[0].conteudo, originalPages[0].conteudo);

  // Failure during Unlike rolls back cleanly to liked + prior timestamp
  const restoredLike = rollbackOptimisticPageLike(
    unlikedRes.nextPages,
    "page-keep",
    unlikedRes.previousLiked,
    unlikedRes.previousLikedAt
  );
  assert.equal(restoredLike[0].favoritado, true);
  assert.equal(restoredLike[0].likedAt, "2026-10-12T15:30:00.000Z");
});

test("7. Like confirmation modal is completely removed and instant optimistic wiring is in place", () => {
  const editorSrc = readSrc("src/components/JournalEditor.tsx");
  const mobileSrc = readSrc("src/components/journal/MobileJournalOverlays.tsx");
  const modesCss = readSrc("src/components/journal/journal-modes.css");

  // Confirmation modal code, state, and handlers must be completely absent
  for (const forbidden of [
    "likeModalOpen",
    "setLikeModalOpen",
    "onOpenLikeModal",
    "AFFECTIVE PAGE KEEP",
    "Like journal page",
    "Volume Keepsakes:",
    "Like this page",
  ]) {
    assert.equal(editorSrc.includes(forbidden), false, `Found obsolete string in JournalEditor: ${forbidden}`);
    assert.equal(mobileSrc.includes(forbidden), false, `Found obsolete string in MobileJournalOverlays: ${forbidden}`);
  }

  // Instant Like triggers directly, stays guarded by !isGuestMode & likeInFlightRef, and rolls back on failure
  assert.ok(editorSrc.includes("applyOptimisticPageLike"));
  assert.ok(editorSrc.includes("rollbackOptimisticPageLike"));
  assert.ok(editorSrc.includes("if (likeInFlightRef.current) return;"));
  assert.ok(editorSrc.includes("onToggleLikePage={"));
  assert.ok(editorSrc.includes("void toggleFavoritoCaderno();"));
  assert.ok(editorSrc.includes("is-like-just-activated"));
  assert.ok(mobileSrc.includes("onToggleLikePage"));
  assert.ok(modesCss.includes("blLikeBtnPop"));
  assert.ok(modesCss.includes("blLikeHeartPop"));

  // Ensure PullInspirationModal (unrelated modal) was preserved
  assert.ok(editorSrc.includes("<PullInspirationModal"));
});

test("8. computeLikedCarouselMetrics produces noticeably larger portrait pages across desktop, tablet, and mobile", () => {
  const {
    computeLikedCarouselMetrics,
    LIKED_PAGE_CANONICAL_WIDTH,
    LIKED_PAGE_CANONICAL_HEIGHT,
  } = loadTsModule("src/lib/liked-pages.ts");

  const canonicalRatio = LIKED_PAGE_CANONICAL_HEIGHT / LIKED_PAGE_CANONICAL_WIDTH;

  const scenarios = [
    { name: "desktop-1920", containerWidth: 1300, viewportHeight: 1080, minW: 440 },
    { name: "desktop-1440", containerWidth: 1120, viewportHeight: 900, minW: 410 },
    { name: "laptop-1280", containerWidth: 960, viewportHeight: 720, minW: 330 },
    { name: "tablet-820", containerWidth: 756, viewportHeight: 1080, minW: 370 },
    { name: "mobile-390", containerWidth: 358, viewportHeight: 844, minW: 220 },
  ];

  for (const s of scenarios) {
    const m = computeLikedCarouselMetrics({
      containerWidth: s.containerWidth,
      viewportHeight: s.viewportHeight,
    });

    assert.ok(
      m.cardWidth >= s.minW,
      `${s.name}: expected cardWidth >= ${s.minW}, got ${m.cardWidth}`
    );

    const expectedHeight = Math.round(m.cardWidth * canonicalRatio);
    assert.ok(
      Math.abs(m.cardHeight - expectedHeight) <= 1,
      `${s.name}: expected aspect-preserving height ~${expectedHeight}, got ${m.cardHeight}`
    );
    assert.ok(m.shellHeight > m.cardHeight, `${s.name}: shellHeight must exceed cardHeight`);
    assert.ok(m.cardWidth < s.containerWidth, `${s.name}: cardWidth must fit inside container`);
    assert.ok(m.spread > 0 && m.depth > 0 && m.perspective >= 1200);
  }
});
