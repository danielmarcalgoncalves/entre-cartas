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

const coordsMod = transpileTsFile("src/lib/sticker-drop-coordinates.ts");
const stikersManifest = JSON.parse(
  fs.readFileSync(
    path.join(frontendDir, "src/lib/stikers-bl-manifest.json"),
    "utf8"
  )
);

const {
  isValidStickerForDrop,
  isPointInsideCanvasRect,
  viewportPointToCanvasDropPosition,
} = coordsMod;

test("Centered drop on Journal Page (580x820) maps accurately at 1x, 0.72x, and mobile scales with scrolled offsets", () => {
  const itemW = 84;
  const itemH = 112;

  // 1x scale at (400, 120)
  const drop1x = viewportPointToCanvasDropPosition({
    clientX: 400 + 290,
    clientY: 120 + 410,
    canvasRect: { left: 400, top: 120, width: 580, height: 820 },
    canonicalWidth: 580,
    canonicalHeight: 820,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "contain",
  });
  assert.deepEqual(drop1x, {
    x: 290 - itemW / 2, // 248
    y: 410 - itemH / 2, // 354
    effectiveScale: 1,
  });

  // 0.72x scaled page in responsive viewport with scrolled negative top
  const scale72 = 0.72;
  const rectW72 = 580 * scale72;
  const rectH72 = 820 * scale72;
  const drop72 = viewportPointToCanvasDropPosition({
    clientX: 350 + rectW72 * 0.5,
    clientY: -60 + rectH72 * 0.5,
    canvasRect: { left: 350, top: -60, width: rectW72, height: rectH72 },
    canonicalWidth: 580,
    canonicalHeight: 820,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "contain",
  });
  assert.equal(drop72.x, 248);
  assert.equal(drop72.y, 354);
  assert.ok(Math.abs(drop72.effectiveScale - scale72) < 1e-6);

  // Mobile 0.58x scale
  const scaleMob = 0.58;
  const rectWMob = 580 * scaleMob;
  const rectHMob = 820 * scaleMob;
  const dropMob = viewportPointToCanvasDropPosition({
    clientX: 26 + rectWMob * 0.25,
    clientY: 88 + rectHMob * 0.75,
    canvasRect: { left: 26, top: 88, width: rectWMob, height: rectHMob },
    canonicalWidth: 580,
    canonicalHeight: 820,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "contain",
  });
  assert.equal(dropMob.x, Math.round(580 * 0.25 - itemW / 2));
  assert.equal(dropMob.y, Math.round(820 * 0.75 - itemH / 2));
});

test("Journal Page edge drops clamp cleanly inside [0..W-itemW, 0..H-itemH]", () => {
  const itemW = 100;
  const itemH = 80;

  // Top-left corner inside canvas -> centered would be (-50, -40), contained to (0, 0)
  const topLeft = viewportPointToCanvasDropPosition({
    clientX: 100,
    clientY: 50,
    canvasRect: { left: 100, top: 50, width: 580, height: 820 },
    canonicalWidth: 580,
    canonicalHeight: 820,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "contain",
  });
  assert.deepEqual(topLeft, { x: 0, y: 0, effectiveScale: 1 });

  // Bottom-right corner inside canvas -> contained to (480, 740)
  const bottomRight = viewportPointToCanvasDropPosition({
    clientX: 680,
    clientY: 870,
    canvasRect: { left: 100, top: 50, width: 580, height: 820 },
    canonicalWidth: 580,
    canonicalHeight: 820,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "contain",
  });
  assert.deepEqual(bottomRight, { x: 480, y: 740, effectiveScale: 1 });
});

test("Cover Canvas (420x594) drop coordinates use cover dimensions and support cover-bleed clamping", () => {
  const itemW = 90;
  const itemH = 120;
  const scale = 0.85;
  const coverRect = {
    left: 410,
    top: 90,
    width: 420 * scale,
    height: 594 * scale,
  };

  // Drop at exact cover center
  const center = viewportPointToCanvasDropPosition({
    clientX: coverRect.left + coverRect.width * 0.5,
    clientY: coverRect.top + coverRect.height * 0.5,
    canvasRect: coverRect,
    canonicalWidth: 420,
    canonicalHeight: 594,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "cover-bleed",
  });
  assert.equal(center.x, 420 / 2 - itemW / 2); // 165
  assert.equal(center.y, 594 / 2 - itemH / 2); // 237

  // Edge bleed at top-left (allows partial bleed matching JournalCoverSurface drag clamp)
  const topLeftEdge = viewportPointToCanvasDropPosition({
    clientX: coverRect.left + 1,
    clientY: coverRect.top + 1,
    canvasRect: coverRect,
    canonicalWidth: 420,
    canonicalHeight: 594,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "cover-bleed",
  });
  assert.equal(topLeftEdge.x, Math.round(1 / scale - itemW / 2));
  assert.equal(topLeftEdge.y, Math.round(1 / scale - itemH / 2));

  // Extreme corner clamps at -floor(itemW*0.6) .. canonicalWidth-24
  const bottomRightEdge = viewportPointToCanvasDropPosition({
    clientX: coverRect.left + coverRect.width,
    clientY: coverRect.top + coverRect.height,
    canvasRect: coverRect,
    canonicalWidth: 420,
    canonicalHeight: 594,
    itemWidth: itemW,
    itemHeight: itemH,
    clampMode: "cover-bleed",
  });
  assert.equal(bottomRightEdge.x, Math.min(420 - 24, 420 - itemW / 2));
  assert.equal(bottomRightEdge.y, Math.min(594 - 24, 594 - itemH / 2));
});

test("Outside-canvas drops and invalid inputs return null cleanly", () => {
  const rect = { left: 200, top: 100, width: 420, height: 594 };

  assert.equal(
    viewportPointToCanvasDropPosition({
      clientX: 199,
      clientY: 200,
      canvasRect: rect,
      canonicalWidth: 420,
      canonicalHeight: 594,
      itemWidth: 80,
      itemHeight: 80,
      clampMode: "cover-bleed",
    }),
    null
  );
  assert.equal(
    viewportPointToCanvasDropPosition({
      clientX: 621,
      clientY: 200,
      canvasRect: rect,
      canonicalWidth: 420,
      canonicalHeight: 594,
      itemWidth: 80,
      itemHeight: 80,
      clampMode: "cover-bleed",
    }),
    null
  );
  assert.equal(
    viewportPointToCanvasDropPosition({
      clientX: 300,
      clientY: 99,
      canvasRect: rect,
      canonicalWidth: 420,
      canonicalHeight: 594,
      itemWidth: 80,
      itemHeight: 80,
      clampMode: "cover-bleed",
    }),
    null
  );
  assert.equal(
    viewportPointToCanvasDropPosition({
      clientX: 300,
      clientY: 695,
      canvasRect: rect,
      canonicalWidth: 420,
      canonicalHeight: 594,
      itemWidth: 80,
      itemHeight: 80,
      clampMode: "cover-bleed",
    }),
    null
  );

  // Invalid rects and non-finite coords
  assert.equal(isPointInsideCanvasRect(100, 100, null), false);
  assert.equal(
    isPointInsideCanvasRect(100, 100, { left: 0, top: 0, width: 0, height: 100 }),
    false
  );
  assert.equal(isPointInsideCanvasRect(Number.NaN, 100, rect), false);

  // Invalid stickers
  assert.equal(isValidStickerForDrop(null, false), false);
  assert.equal(
    isValidStickerForDrop({ id: "", defaultWidth: 80, defaultHeight: 80 }, false),
    false
  );
  assert.equal(
    isValidStickerForDrop({ id: "s1", defaultWidth: 0, defaultHeight: 80 }, false),
    false
  );
  assert.equal(
    isValidStickerForDrop(
      { id: "s1", defaultWidth: 80, defaultHeight: 80, url: "" },
      true
    ),
    false
  );
  assert.equal(
    isValidStickerForDrop(
      { id: "s1", defaultWidth: 80, defaultHeight: 80, url: "/images/StikersBL/foo.png" },
      true
    ),
    true
  );
});

test("Every catalog sticker in stikers-bl-manifest.json has valid drop dimensions, URL, and natural aspect ratio", () => {
  assert.ok(Array.isArray(stikersManifest.stickers));
  assert.ok(stikersManifest.stickers.length > 0);
  for (const stk of stikersManifest.stickers) {
    assert.equal(isValidStickerForDrop(stk, true), true, `Invalid sticker: ${stk?.id}`);
    if (typeof stk.width === "number" && typeof stk.height === "number" && stk.height > 0) {
      const naturalRatio = stk.width / stk.height;
      const defaultRatio = stk.defaultWidth / stk.defaultHeight;
      assert.ok(
        Math.abs(naturalRatio - defaultRatio) < 0.08,
        `Aspect ratio drift on ${stk.id}: natural=${naturalRatio}, default=${defaultRatio}`
      );
    }
  }
});
