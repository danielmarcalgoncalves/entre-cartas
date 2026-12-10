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

function loadCropModule() {
  const sourcePath = path.join(frontendDir, "src", "lib", "profile-photo-crop.ts");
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

const FRAME = { width: 186, height: 183 };
const SAMPLE_IMAGES = [
  { label: "portrait", dims: { width: 1000, height: 2000 } },
  { label: "landscape", dims: { width: 2400, height: 1200 } },
  { label: "square", dims: { width: 1000, height: 1000 } },
  { label: "high-res", dims: { width: 6000, height: 4000 } },
];

function assertCoversFrame(layout, frame, label) {
  const eps = 1e-6;
  assert.ok(layout.left <= eps, `${label}: left edge ${layout.left} exposed margin`);
  assert.ok(layout.right >= frame.width - eps, `${label}: right edge ${layout.right} < ${frame.width}`);
  assert.ok(layout.top <= eps, `${label}: top edge ${layout.top} exposed margin`);
  assert.ok(layout.bottom >= frame.height - eps, `${label}: bottom edge ${layout.bottom} < ${frame.height}`);
  assert.ok(layout.displayedWidth >= frame.width - eps, `${label}: displayedWidth smaller than frame`);
  assert.ok(layout.displayedHeight >= frame.height - eps, `${label}: displayedHeight smaller than frame`);
}

test("initial cover scale covers 100% of frame across portrait, landscape, square, and high-res photos", () => {
  const { computeMinCoverScale, computeCropLayout, DEFAULT_PROFILE_PHOTO_CROP } = loadCropModule();

  for (const sample of SAMPLE_IMAGES) {
    const sMin = computeMinCoverScale(FRAME, sample.dims);
    const expectedMin = Math.max(FRAME.width / sample.dims.width, FRAME.height / sample.dims.height);
    assert.ok(Math.abs(sMin - expectedMin) < 1e-9, `${sample.label}: expected S_min=${expectedMin}, got ${sMin}`);

    const layout = computeCropLayout(DEFAULT_PROFILE_PHOTO_CROP, FRAME, sample.dims);
    assertCoversFrame(layout, FRAME, sample.label);

    const renderedAspect = layout.displayedWidth / layout.displayedHeight;
    const naturalAspect = sample.dims.width / sample.dims.height;
    assert.ok(Math.abs(renderedAspect - naturalAspect) < 1e-6, `${sample.label}: aspect ratio distorted`);
  }
});

test("portrait photo at zoom 1.0 pans cleanly to exact top and bottom edges with zero horizontal slack", () => {
  const { computeCropLayout, panCropStateByDelta, computeSourceCropRect } = loadCropModule();
  const portrait = { width: 1000, height: 2000 };
  const start = { normX: 0, normY: 0, zoom: 1 };

  const initialLayout = computeCropLayout(start, FRAME, portrait);
  assert.equal(initialLayout.maxPanX, 0);
  assert.ok(initialLayout.maxPanY > 0);

  // Drag image down as far as possible -> top edge aligns cleanly with 0
  const pannedDown = panCropStateByDelta(start, 999, 999, 0, FRAME, portrait);
  const downLayout = computeCropLayout(pannedDown, FRAME, portrait);
  assert.ok(Math.abs(downLayout.top) < 1e-6, `Expected top === 0, got ${downLayout.top}`);
  assert.equal(downLayout.tx, 0);
  assertCoversFrame(downLayout, FRAME, "portrait max down");
  const downRect = computeSourceCropRect(pannedDown, FRAME, portrait);
  assert.ok(Math.abs(downRect.sy) < 1e-6, `Expected source sy === 0, got ${downRect.sy}`);

  // Drag image up as far as possible -> bottom edge aligns cleanly with FRAME.height
  const pannedUp = panCropStateByDelta(start, -999, -999, 0, FRAME, portrait);
  const upLayout = computeCropLayout(pannedUp, FRAME, portrait);
  assert.ok(Math.abs(upLayout.bottom - FRAME.height) < 1e-6, `Expected bottom === ${FRAME.height}, got ${upLayout.bottom}`);
  assertCoversFrame(upLayout, FRAME, "portrait max up");
  const upRect = computeSourceCropRect(pannedUp, FRAME, portrait);
  assert.ok(Math.abs(upRect.sy + upRect.sh - portrait.height) < 1e-4, "Expected bottom of source image reached");
});

test("landscape photo at zoom 1.0 pans cleanly to exact left and right edges with zero vertical slack", () => {
  const { computeCropLayout, panCropStateByDelta, computeSourceCropRect } = loadCropModule();
  const landscape = { width: 2400, height: 1200 };
  const start = { normX: 0, normY: 0, zoom: 1 };

  const initialLayout = computeCropLayout(start, FRAME, landscape);
  assert.ok(initialLayout.maxPanX > 0);
  assert.equal(initialLayout.maxPanY, 0);

  // Drag right as far as possible -> left edge === 0
  const pannedRight = panCropStateByDelta(start, 999, 999, 0, FRAME, landscape);
  const rightLayout = computeCropLayout(pannedRight, FRAME, landscape);
  assert.ok(Math.abs(rightLayout.left) < 1e-6);
  assert.equal(rightLayout.ty, 0);
  assertCoversFrame(rightLayout, FRAME, "landscape max right");
  const rightRect = computeSourceCropRect(pannedRight, FRAME, landscape);
  assert.ok(Math.abs(rightRect.sx) < 1e-6);

  // Drag left as far as possible -> right edge === FRAME.width
  const pannedLeft = panCropStateByDelta(start, -999, -999, 0, FRAME, landscape);
  const leftLayout = computeCropLayout(pannedLeft, FRAME, landscape);
  assert.ok(Math.abs(leftLayout.right - FRAME.width) < 1e-6);
  assertCoversFrame(leftLayout, FRAME, "landscape max left");
  const leftRect = computeSourceCropRect(pannedLeft, FRAME, landscape);
  assert.ok(Math.abs(leftRect.sx + leftRect.sw - landscape.width) < 1e-4);
});

test("zooming in expands valid bounds along both axes and zooming back out clamps without black margins", () => {
  const { zoomCropState, panCropStateByDelta, computeCropLayout, MIN_CROP_ZOOM, MAX_CROP_ZOOM } =
    loadCropModule();

  for (const sample of SAMPLE_IMAGES) {
    // Below minimum zoom is clamped to MIN_CROP_ZOOM (1.0)
    const tooSmall = zoomCropState({ normX: 0.2, normY: 0.2, zoom: 1 }, 0.4, FRAME, sample.dims);
    assert.equal(tooSmall.zoom, MIN_CROP_ZOOM);
    assertCoversFrame(computeCropLayout(tooSmall, FRAME, sample.dims), FRAME, `${sample.label} min zoom`);

    // Above maximum zoom is clamped to MAX_CROP_ZOOM
    const tooLarge = zoomCropState({ normX: 0, normY: 0, zoom: 1 }, 10, FRAME, sample.dims);
    assert.equal(tooLarge.zoom, MAX_CROP_ZOOM);

    // Zoom to 2.0, pan aggressively to every corner, and verify zero margins
    const zoomed = zoomCropState({ normX: 0, normY: 0, zoom: 1 }, 2.0, FRAME, sample.dims);
    const zoomedLayout = computeCropLayout(zoomed, FRAME, sample.dims);
    assert.ok(zoomedLayout.maxPanX > 0 && zoomedLayout.maxPanY > 0, `${sample.label}: should pan on both axes at 2x`);

    for (const [dx, dy] of [
      [5000, 5000],
      [-5000, 5000],
      [5000, -5000],
      [-5000, -5000],
    ]) {
      const corner = panCropStateByDelta(zoomed, dx, dy, -2.4, FRAME, sample.dims);
      const cornerLayout = computeCropLayout(corner, FRAME, sample.dims);
      assertCoversFrame(cornerLayout, FRAME, `${sample.label} corner (${dx},${dy})`);

      // Zooming all the way back to 1.0 from an extreme corner still strictly covers the frame
      const unzoomed = zoomCropState(corner, 1.0, FRAME, sample.dims);
      const unzoomedLayout = computeCropLayout(unzoomed, FRAME, sample.dims);
      assertCoversFrame(unzoomedLayout, FRAME, `${sample.label} unzoomed from corner (${dx},${dy})`);
    }
  }
});

test("zoomCropState preserves focal offset when space permits", () => {
  const { zoomCropState } = loadCropModule();
  const square = { width: 1000, height: 1000 };
  const zoomedIn = { normX: 0.2, normY: -0.1, zoom: 2.0 };
  const zoomedMore = zoomCropState(zoomedIn, 2.5, FRAME, square);

  assert.equal(zoomedMore.zoom, 2.5);
  assert.ok(Math.abs(zoomedMore.normX - 0.25) < 1e-6);
  assert.ok(Math.abs(zoomedMore.normY - -0.125) < 1e-6);
});

test("computeSourceCropRect preserves exact frame aspect ratio and bounds", () => {
  const { computeSourceCropRect } = loadCropModule();
  const frameAspect = FRAME.width / FRAME.height;

  for (const sample of SAMPLE_IMAGES) {
    for (const zoom of [1, 1.45, 2.2, 3]) {
      for (const [normX, normY] of [
        [0, 0],
        [0.4, -0.35],
        [-0.5, 0.5],
      ]) {
        const rect = computeSourceCropRect({ normX, normY, zoom }, FRAME, sample.dims);
        assert.ok(rect.sx >= 0 && rect.sy >= 0);
        assert.ok(rect.sx + rect.sw <= sample.dims.width + 1e-4);
        assert.ok(rect.sy + rect.sh <= sample.dims.height + 1e-4);
        assert.ok(Math.abs(rect.sw / rect.sh - frameAspect) < 1e-4, `${sample.label} zoom=${zoom} aspect mismatch`);
      }
    }
  }
});

test("canAdjustCurrentPhoto and parseStoredCropState handle visibility and legacy storage safely", () => {
  const { canAdjustCurrentPhoto, parseStoredCropState, DEFAULT_PROFILE_PHOTO_CROP } = loadCropModule();

  assert.equal(canAdjustCurrentPhoto(null), false);
  assert.equal(canAdjustCurrentPhoto(undefined), false);
  assert.equal(canAdjustCurrentPhoto(""), false);
  assert.equal(canAdjustCurrentPhoto("   "), false);
  assert.equal(canAdjustCurrentPhoto("/api/profile/avatar/usuario-1-123.jpg"), true);
  assert.equal(canAdjustCurrentPhoto("/api/profile/default-avatars/fox"), true);

  // Legacy `{ offsetX, offsetY, scale }` format resets cleanly to default
  const legacy = JSON.stringify({ offsetX: -45, offsetY: 45, scale: 1 });
  assert.deepEqual(parseStoredCropState(legacy), DEFAULT_PROFILE_PHOTO_CROP);

  // Current format round-trips with clamped zoom
  const valid = JSON.stringify({ normX: 0.15, normY: -0.25, zoom: 1.75 });
  assert.deepEqual(parseStoredCropState(valid), { normX: 0.15, normY: -0.25, zoom: 1.75 });

  assert.deepEqual(parseStoredCropState("{bad json"), DEFAULT_PROFILE_PHOTO_CROP);
});
