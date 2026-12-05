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

function loadCollectionLayoutModule() {
  const coverSource = fs.readFileSync(
    path.join(frontendDir, "src", "lib", "cover-design.ts"),
    "utf8"
  );
  const coverOut = ts.transpileModule(coverSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const coverMod = { exports: {} };
  new Function("exports", "require", "module", coverOut.outputText)(
    coverMod.exports,
    require,
    coverMod
  );

  const layoutSource = fs.readFileSync(
    path.join(frontendDir, "src", "lib", "collection-layout.ts"),
    "utf8"
  );
  const layoutOut = ts.transpileModule(layoutSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const layoutMod = { exports: {} };
  const customRequire = (spec) => {
    if (spec === "@/lib/cover-design") return coverMod.exports;
    return require(spec);
  };
  new Function("exports", "require", "module", layoutOut.outputText)(
    layoutMod.exports,
    customRequire,
    layoutMod
  );

  return { coverMod: coverMod.exports, layoutMod: layoutMod.exports };
}

function createSeededRng(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test("mapNotebookToCollectionItem preserves exact cover colors, images, text elements, and legacy covers", () => {
  const { layoutMod } = loadCollectionLayoutModule();

  for (const colorId of ["marrom", "verde", "vinho", "preto"]) {
    const nb = {
      id: `vol-${colorId}`,
      nome: `Volume ${colorId}`,
      corCapa: colorId,
      paginas: [{ id: "p1" }, { id: "p2" }],
      capa: {
        version: 1,
        backgroundColorId: colorId,
        elements: [
          {
            id: "img-1",
            kind: "image",
            objectKey: `journal/1/vol-${colorId}/pic.jpg`,
            url: `/api/journal/media/1/vol-${colorId}/pic.jpg`,
            x: 80,
            y: 90,
            width: 180,
            height: 220,
            rotation: -7,
            zIndex: 1,
            style: "polaroid",
          },
          {
            id: "txt-1",
            kind: "text",
            text: "Autumn Memories",
            x: 70,
            y: 350,
            width: 260,
            height: 64,
            rotation: 4,
            zIndex: 2,
            fontFamilyId: "cormorant",
            fontSize: 32,
            color: "#ead0a1",
            align: "center",
          },
        ],
      },
    };

    const item = layoutMod.mapNotebookToCollectionItem(nb);
    assert.equal(item.id, nb.id);
    assert.equal(item.title, nb.nome);
    assert.equal(item.coverColor, colorId);
    assert.equal(item.pageCount, 2);
    assert.equal(item.coverDesign.backgroundColorId, colorId);
    assert.equal(item.coverDesign.elements.length, 2);
    assert.equal(item.coverDesign.elements[0].url, nb.capa.elements[0].url);
    assert.equal(item.coverDesign.elements[0].rotation, -7);
    assert.equal(item.coverDesign.elements[1].text, "Autumn Memories");
    assert.equal(item.coverDesign.elements[1].zIndex, 2);
  }

  const legacyItem = layoutMod.mapNotebookToCollectionItem({
    id: "legacy-1",
    nome: "Old Diary",
    corCapa: "vinho",
    paginas: [],
    capa: null,
  });
  assert.equal(legacyItem.coverColor, "vinho");
  assert.equal(legacyItem.coverDesign.backgroundColorId, "vinho");
  assert.deepEqual(legacyItem.coverDesign.elements, []);
});

test("Empty collection generates zero fake journals", () => {
  const { layoutMod } = loadCollectionLayoutModule();
  const reconciled = layoutMod.reconcileCollectionLayouts([], {});
  assert.deepEqual(reconciled.layouts, {});
  assert.deepEqual(reconciled.addedLayouts, {});
  assert.deepEqual(reconciled.migratedLayouts, {});

  const projected = layoutMod.projectCollectionLayoutsToViewport([], {}, {
    tableWidth: 1200,
    availableHeight: 720,
    isMobile: false,
    isTablet: false,
  });
  assert.equal(projected.projected.length, 0);
  assert.ok(projected.tableHeight >= 460);
});

test("generateNextJournalLayout produces upright portrait tilts, larger books, tight spacing, and zero hidden covers across 1..18 journals", () => {
  const { layoutMod } = loadCollectionLayoutModule();

  assert.equal(layoutMod.COLLECTION_BOOK_NATIVE_WIDTH, 340);
  assert.equal(layoutMod.COLLECTION_BOOK_NATIVE_HEIGHT, 481);
  // Confirm exact 420:594 cover aspect ratio preserved
  const aspectRatio =
    layoutMod.COLLECTION_BOOK_NATIVE_WIDTH /
    layoutMod.COLLECTION_BOOK_NATIVE_HEIGHT;
  assert.ok(Math.abs(aspectRatio - 420 / 594) < 0.002);

  for (const count of [1, 3, 6, 10, 18]) {
    const rng = createSeededRng(100 + count);
    const layouts = [];
    for (let i = 0; i < count; i += 1) {
      const next = layoutMod.generateNextJournalLayout(
        `nb-${i + 1}`,
        layouts,
        rng
      );
      layouts.push(next);
    }

    assert.equal(layouts.length, count);

    // Every journal must be upright portrait (|rotation| <= 16, orientation === "vertical")
    for (const l of layouts) {
      assert.equal(l.orientation, "vertical", "Journal must stay upright portrait");
      assert.ok(
        Math.abs(l.rotation) <= layoutMod.MAX_PORTRAIT_ROTATION_DEG,
        `Rotation ${l.rotation} exceeds upright portrait limit`
      );
    }

    if (count >= 3) {
      const hasClockwise = layouts.some((l) => l.rotation > 0.5);
      const hasCounterClockwise = layouts.some((l) => l.rotation < -0.5);
      assert.equal(hasClockwise, true, "Should include clockwise portrait tilts");
      assert.equal(hasCounterClockwise, true, "Should include counterclockwise portrait tilts");

      const uniqueAngles = new Set(layouts.map((l) => l.rotation.toFixed(1)));
      assert.ok(uniqueAngles.size >= 3, "Angles should vary naturally");
    }

    const items = layouts.map((l) =>
      layoutMod.mapNotebookToCollectionItem({
        id: l.journalId,
        nome: l.journalId,
        corCapa: "marrom",
        paginas: [],
      })
    );
    const layoutMap = Object.fromEntries(layouts.map((l) => [l.journalId, l]));
    const { projected } = layoutMod.projectCollectionLayoutsToViewport(
      items,
      layoutMap,
      {
        tableWidth: 1280,
        availableHeight: 760,
        isMobile: false,
        isTablet: false,
      }
    );

    assert.equal(projected.length, count);

    for (let i = 0; i < projected.length; i += 1) {
      const p = projected[i];
      const w = layoutMod.COLLECTION_BOOK_NATIVE_WIDTH * p.visualScale;
      const h = layoutMod.COLLECTION_BOOK_NATIVE_HEIGHT * p.visualScale;

      // Books must be substantially larger (>= 250px wide on 1280px desktop)
      assert.ok(w >= 250, `Expected larger desktop width >= 250px, got ${w.toFixed(1)}px`);

      const fp = layoutMod.getRotatedFootprint(w, h, p.rotationDeg);
      assert.ok(p.centerX - fp.width / 2 >= 0, "Journal must not clip past left table edge");
      assert.ok(p.centerX + fp.width / 2 <= 1280, "Journal must not clip past right table edge");
      assert.ok(p.centerY - fp.height / 2 >= 0, "Journal must not clip past top table edge");

      let nearestObbGap = Infinity;
      for (let j = 0; j < projected.length; j += 1) {
        if (i === j) continue;
        const q = projected[j];
        const qw = layoutMod.COLLECTION_BOOK_NATIVE_WIDTH * q.visualScale;
        const qh = layoutMod.COLLECTION_BOOK_NATIVE_HEIGHT * q.visualScale;
        const overlap = layoutMod.computeObbOverlapDepth(
          { cx: p.centerX, cy: p.centerY, hw: w / 2, hh: h / 2, rotationDeg: p.rotationDeg },
          { cx: q.centerX, cy: q.centerY, hw: qw / 2, hh: qh / 2, rotationDeg: q.rotationDeg }
        );
        const centerDist = Math.hypot(p.centerX - q.centerX, p.centerY - q.centerY);
        assert.ok(overlap <= 28, `Excessive overlap (${overlap.toFixed(1)}px) between ${p.item.id} and ${q.item.id}`);
        assert.ok(centerDist >= 200, `Centers too close (${centerDist.toFixed(1)}px) — risk of hiding cover`);
        nearestObbGap = Math.min(nearestObbGap, -overlap);
      }

      // Multi-journal collections stay closely grouped instead of stranded across empty void
      if (count >= 2 && count <= 6) {
        assert.ok(
          nearestObbGap <= 90,
          `Expected compact neighbor grouping (gap <= 90px), got ${nearestObbGap.toFixed(1)}px for ${p.item.id}`
        );
      }
    }
  }
});

test("reconcileCollectionLayouts preserves portrait layouts, migrates legacy horizontal layouts deterministically, and deduplicates", () => {
  const { layoutMod } = loadCollectionLayoutModule();
  const rng = createSeededRng(777);

  const mkItem = (id, title = id, serverLayout = null) =>
    layoutMod.mapNotebookToCollectionItem({
      id,
      nome: title,
      corCapa: "verde",
      paginas: [],
      collectionLayout: serverLayout,
    });

  const initial = layoutMod.reconcileCollectionLayouts(
    [mkItem("j1"), mkItem("j2"), mkItem("j1")],
    {},
    rng
  );
  assert.deepEqual(Object.keys(initial.layouts).sort(), ["j1", "j2"]);

  const j1Original = { ...initial.layouts.j1 };
  const j2Original = { ...initial.layouts.j2 };

  const afterAdd = layoutMod.reconcileCollectionLayouts(
    [mkItem("j1", "Renamed Title"), mkItem("j2"), mkItem("j3")],
    initial.layouts,
    rng
  );
  assert.deepEqual(afterAdd.layouts.j1, j1Original);
  assert.deepEqual(afterAdd.layouts.j2, j2Original);
  assert.ok(afterAdd.layouts.j3);
  assert.equal(afterAdd.layouts.j3.orientation, "vertical");
  assert.ok(Math.abs(afterAdd.layouts.j3.rotation) <= 16);
  assert.deepEqual(Object.keys(afterAdd.addedLayouts), ["j3"]);

  const afterDelete = layoutMod.reconcileCollectionLayouts(
    [mkItem("j1", "Renamed Title"), mkItem("j3")],
    afterAdd.layouts,
    rng
  );
  assert.deepEqual(afterDelete.layouts.j1, j1Original);
  assert.deepEqual(afterDelete.layouts.j3, afterAdd.layouts.j3);
  assert.equal("j2" in afterDelete.layouts, false);
  assert.deepEqual(afterDelete.removedIds, ["j2"]);

  // Legacy horizontal layout from previous build must normalize deterministically to upright portrait
  const legacyHorizontal = {
    journalId: "j-legacy",
    x: 0.62,
    y: 0.44,
    rotation: -84,
    orientation: "horizontal",
    scale: 0.98,
    zIndex: 4,
  };
  const migratedA = layoutMod.reconcileCollectionLayouts(
    [mkItem("j-legacy", "Legacy Horizontal")],
    { "j-legacy": legacyHorizontal },
    rng
  );
  const migratedB = layoutMod.reconcileCollectionLayouts(
    [mkItem("j-legacy", "Legacy Horizontal")],
    { "j-legacy": legacyHorizontal },
    rng
  );
  assert.deepEqual(migratedA.layouts["j-legacy"], migratedB.layouts["j-legacy"]);
  assert.equal(migratedA.layouts["j-legacy"].orientation, "vertical");
  assert.ok(migratedA.layouts["j-legacy"].rotation < 0);
  assert.ok(Math.abs(migratedA.layouts["j-legacy"].rotation) <= 16);
  assert.equal(migratedA.layouts["j-legacy"].x, 0.62);
  assert.equal(migratedA.layouts["j-legacy"].y, 0.44);
  assert.deepEqual(Object.keys(migratedA.migratedLayouts), ["j-legacy"]);
});

test("projectCollectionLayoutsToViewport adapts cleanly across Desktop, Tablet, and Mobile", () => {
  const { layoutMod } = loadCollectionLayoutModule();
  const rng = createSeededRng(2026);
  const items = Array.from({ length: 7 }, (_, i) =>
    layoutMod.mapNotebookToCollectionItem({
      id: `resp-${i + 1}`,
      nome: `Journal ${i + 1}`,
      corCapa: ["marrom", "verde", "vinho", "preto"][i % 4],
      paginas: [],
    })
  );
  const { layouts } = layoutMod.reconcileCollectionLayouts(items, {}, rng);

  const viewports = [
    { name: "desktop-1440", tableWidth: 1368, availableHeight: 840, isMobile: false, isTablet: false },
    { name: "desktop-1280", tableWidth: 1208, availableHeight: 680, isMobile: false, isTablet: false },
    { name: "tablet-820", tableWidth: 748, availableHeight: 940, isMobile: false, isTablet: true },
    { name: "mobile-375", tableWidth: 375, availableHeight: 610, isMobile: true, isTablet: false },
  ];

  for (const vp of viewports) {
    const res = layoutMod.projectCollectionLayoutsToViewport(items, layouts, vp);
    assert.equal(res.projected.length, 7);
    for (let i = 0; i < res.projected.length; i += 1) {
      const p = res.projected[i];
      const w = layoutMod.COLLECTION_BOOK_NATIVE_WIDTH * p.visualScale;
      const h = layoutMod.COLLECTION_BOOK_NATIVE_HEIGHT * p.visualScale;
      const fp = layoutMod.getRotatedFootprint(w, h, p.rotationDeg);

      assert.ok(Math.abs(p.rotationDeg) <= 16, `${vp.name}: rotation must stay upright portrait`);
      assert.ok(p.centerX - fp.width / 2 >= 0, `${vp.name}: left edge inside`);
      assert.ok(p.centerX + fp.width / 2 <= vp.tableWidth + 1, `${vp.name}: right edge inside`);
      assert.ok(p.centerY + fp.height / 2 <= res.tableHeight, `${vp.name}: bottom inside tableHeight`);

      if (vp.isMobile) {
        assert.ok(w >= 200, `Mobile books should be large and readable (got ${w.toFixed(1)}px)`);
        for (let j = i + 1; j < res.projected.length; j += 1) {
          const q = res.projected[j];
          const qw = layoutMod.COLLECTION_BOOK_NATIVE_WIDTH * q.visualScale;
          const qh = layoutMod.COLLECTION_BOOK_NATIVE_HEIGHT * q.visualScale;
          const overlap = layoutMod.computeObbOverlapDepth(
            { cx: p.centerX, cy: p.centerY, hw: w / 2, hh: h / 2, rotationDeg: p.rotationDeg },
            { cx: q.centerX, cy: q.centerY, hw: qw / 2, hh: qh / 2, rotationDeg: q.rotationDeg }
          );
          assert.ok(overlap <= 0, `Mobile should have zero overlap (got ${overlap})`);
        }
      }
    }
  }
});

test("computeFocusedJournalTransform centers focused journal cleanly within desktop, tablet, and mobile viewports", () => {
  const { layoutMod } = loadCollectionLayoutModule();

  const cases = [
    [1440, 900, 72],
    [820, 1024, 72],
    [375, 667, 0],
  ];

  for (const [vw, vh, sidebarLeft] of cases) {
    const tx = layoutMod.computeFocusedJournalTransform({
      anchorRect: { left: sidebarLeft + 40, top: 140, width: 340, height: 481 },
      viewportWidth: vw,
      viewportHeight: vh,
      sidebarInsetLeft: sidebarLeft,
    });

    assert.ok(tx.displayWidth <= vw - sidebarLeft - 24);
    assert.ok(tx.displayHeight <= vh - 120);
    assert.ok(tx.targetCenterX >= sidebarLeft + tx.displayWidth / 2);
    assert.ok(tx.targetCenterY >= tx.displayHeight / 2);
  }
});
