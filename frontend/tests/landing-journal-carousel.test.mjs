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

const moduleCache = new Map();

function resolveTsTarget(fromFile, specifier) {
  let base;
  if (specifier.startsWith("@/")) {
    base = path.join(frontendDir, "src", specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }

  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function loadTsxModule(relativeOrAbsPath) {
  const sourcePath = path.isAbsolute(relativeOrAbsPath)
    ? relativeOrAbsPath
    : path.join(frontendDir, relativeOrAbsPath);

  if (moduleCache.has(sourcePath)) {
    return moduleCache.get(sourcePath).exports;
  }

  const sourceCode = fs.readFileSync(sourcePath, "utf8");
  const transpiled = ts.transpileModule(sourceCode, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });

  const mod = { exports: {} };
  moduleCache.set(sourcePath, mod);

  const customRequire = (specifier) => {
    const resolved = resolveTsTarget(sourcePath, specifier);
    if (resolved) {
      return loadTsxModule(resolved);
    }
    if (specifier === "react" || specifier === "react/jsx-runtime" || specifier === "react-dom/server") {
      return require(path.join(frontendDir, "node_modules", specifier));
    }
    return require(specifier);
  };

  const fn = new Function("exports", "require", "module", transpiled.outputText);
  fn(mod.exports, customRequire, mod);
  return mod.exports;
}

function readSrc(relativePath) {
  return fs.readFileSync(path.join(frontendDir, relativePath), "utf8");
}

test("1. A5 physical page geometry preserves portrait ~0.705 proportions across desktop, tablet, and mobile", () => {
  const {
    A5_PAGE_WIDTH_MM,
    A5_PAGE_HEIGHT_MM,
    A5_PAGE_ASPECT,
    OPEN_SPREAD_ASPECT,
    spreadAspect,
    spreadWidth,
    spreadDimensions,
  } = loadTsxModule("src/lib/journal-spread-carousel-math.ts");

  assert.equal(A5_PAGE_WIDTH_MM, 148);
  assert.equal(A5_PAGE_HEIGHT_MM, 210);
  assert.ok(Math.abs(A5_PAGE_ASPECT - 0.70476) < 0.001);
  assert.ok(Math.abs(OPEN_SPREAD_ASPECT - 1.40952) < 0.001);

  assert.equal(spreadWidth(0, 600), 0);
  assert.equal(spreadWidth(1200, 0), 0);
  assert.deepEqual(spreadDimensions(-10, 400).width, 0);

  const viewports = [
    { name: "desktop-1920", stageW: 1260, stageH: 640 },
    { name: "desktop-1440", stageW: 1260, stageH: 540 },
    { name: "laptop-1280", stageW: 1180, stageH: 450 },
    { name: "tablet-768", stageW: 737, stageH: 500 },
    { name: "mobile-390", stageW: 370, stageH: 350 },
    { name: "mobile-320", stageW: 304, stageH: 280 },
  ];

  for (const vp of viewports) {
    assert.equal(spreadAspect(vp.stageW, vp.stageH), OPEN_SPREAD_ASPECT);
    const dims = spreadDimensions(vp.stageW, vp.stageH);

    assert.ok(dims.width > 0 && dims.width % 2 === 0, `${vp.name}: width must be positive even integer`);
    assert.ok(dims.width <= vp.stageW, `${vp.name}: spread width must fit inside stage`);
    assert.ok(dims.height <= vp.stageH, `${vp.name}: spread height must fit inside stage`);
    assert.equal(dims.pageWidth, dims.width / 2, `${vp.name}: left & right pages split equally`);
    assert.ok(dims.pageWidth < dims.pageHeight, `${vp.name}: individual page must be portrait oriented`);
    assert.ok(
      Math.abs(dims.pageAspect - A5_PAGE_ASPECT) < 0.006,
      `${vp.name}: pageAspect ${dims.pageAspect.toFixed(4)} drifted from A5 ${A5_PAGE_ASPECT.toFixed(4)}`
    );
    assert.ok(
      Math.abs(dims.spreadAspect - OPEN_SPREAD_ASPECT) < 0.008,
      `${vp.name}: spreadAspect drifted from open A5 spread ratio`
    );
  }
});

test("2. 3D poseFor, settle, durationFor, and easing preserve supplied carousel mechanics", () => {
  const { OPEN, SIDE, FOLD, clamp, poseFor, settle, durationFor, easeInOut, easeOut } = loadTsxModule(
    "src/lib/journal-spread-carousel-math.ts"
  );

  assert.equal(OPEN, 5);
  assert.equal(SIDE, 80);
  assert.equal(FOLD, 174);
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-2, 0, 3), 0);

  const center = poseFor(0, 700);
  assert.equal(center.x, 0);
  assert.equal(center.z, 0);
  assert.equal(center.left, OPEN);
  assert.equal(center.right, -OPEN);
  assert.equal(center.shadeLeft, 0);
  assert.equal(center.shadeRight, 0);
  assert.equal(center.opacity, 1);
  assert.equal(center.hidden, false);

  const rightNeighbor = poseFor(1, 700);
  assert.ok(rightNeighbor.x > 0);
  assert.ok(rightNeighbor.z < 0);
  assert.equal(rightNeighbor.left, FOLD);
  assert.equal(rightNeighbor.right, -SIDE);
  assert.equal(rightNeighbor.shadeLeft, 0.62);
  assert.equal(rightNeighbor.shadeRight, 0.62);

  const leftNeighbor = poseFor(-1, 700);
  assert.ok(leftNeighbor.x < 0);
  assert.ok(leftNeighbor.z < 0);
  assert.equal(leftNeighbor.left, SIDE);
  assert.equal(leftNeighbor.right, -FOLD);
  assert.equal(leftNeighbor.shadeRight, 0.62);
  assert.equal(leftNeighbor.shadeLeft, 0.62);

  const midTurn = poseFor(0.5, 700);
  assert.ok(midTurn.shadeLeft > 0 && midTurn.shadeLeft < 0.62);
  assert.ok(midTurn.shadeRight > 0 && midTurn.shadeRight < 0.62);

  const far = poseFor(7.3, 700);
  assert.equal(far.hidden, true);
  assert.equal(far.opacity, 0);

  assert.equal(settle(2.2, 0, 8), 2);
  assert.equal(settle(2.2, 5, 8), 3);
  assert.equal(settle(2.2, 10, 8), 4);
  assert.equal(settle(0, -10, 8), 0);
  assert.equal(settle(7, 10, 8), 7);

  assert.equal(durationFor(0), 0);
  assert.ok(durationFor(3) > durationFor(1));
  assert.equal(easeInOut(0), 0);
  assert.equal(easeInOut(1), 1);
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
});

test("3. Sample spreads are strictly static, local, unique, bounded per page, and English-only", () => {
  const { LANDING_JOURNAL_SPREADS } = loadTsxModule("src/data/landing-journal-spreads.ts");
  const dataSource = readSrc("src/data/landing-journal-spreads.ts");

  assert.equal(LANDING_JOURNAL_SPREADS.length, 8);
  assert.equal(dataSource.includes("picsum.photos"), false);
  assert.equal(dataSource.includes("http://"), false);
  assert.equal(dataSource.includes("https://"), false);
  assert.equal(dataSource.includes("/api/"), false);
  assert.equal(dataSource.includes("localStorage"), false);
  assert.equal(dataSource.includes("fetch("), false);

  const ids = new Set();
  const seenPhotoSrcs = new Set();

  for (const spread of LANDING_JOURNAL_SPREADS) {
    assert.ok(spread.id && !ids.has(spread.id), `Duplicate or missing spread id: ${spread.id}`);
    ids.add(spread.id);
    assert.ok(["brown", "green", "wine"].includes(spread.coverColor), `Invalid coverColor on ${spread.id}`);
    assert.ok(spread.leftPage && spread.rightPage, `${spread.id} must define independent left and right pages`);

    for (const [sideName, page] of [
      ["leftPage", spread.leftPage],
      ["rightPage", spread.rightPage],
    ]) {
      for (const photo of page.photos ?? []) {
        assert.ok(photo.src.startsWith("/images/"), `${spread.id}.${sideName} photo must be local: ${photo.src}`);
        assert.equal(seenPhotoSrcs.has(photo.src), false, `Photo reused across spreads: ${photo.src}`);
        seenPhotoSrcs.add(photo.src);

        const diskPath = path.join(frontendDir, "public", photo.src.replace(/^\//, ""));
        assert.ok(fs.existsSync(diskPath), `Missing local photo asset on disk: ${diskPath}`);

        assert.ok(photo.x >= 5 && photo.x + photo.w <= 95, `${spread.id}.${sideName} photo out of bounds`);
        assert.ok(photo.y >= 5 && photo.y <= 90, `${spread.id}.${sideName} photo Y out of bounds`);
      }

      for (const sticker of page.stickers ?? []) {
        if (sticker.kind === "image") {
          assert.ok(sticker.src?.startsWith("/images/landing-journal/stickers/"));
          const diskPath = path.join(frontendDir, "public", sticker.src.replace(/^\//, ""));
          assert.ok(fs.existsSync(diskPath), `Missing local sticker asset on disk: ${diskPath}`);
        } else {
          assert.equal(sticker.kind, "svg");
          assert.ok(sticker.motif, `Missing SVG motif on ${spread.id}.${sideName}`);
        }
        assert.ok(sticker.x >= 4 && sticker.x + sticker.w <= 96, `${spread.id}.${sideName} sticker out of bounds`);
      }

      for (const txt of page.texts ?? []) {
        assert.ok(txt.x >= 5 && txt.x + txt.w <= 95, `${spread.id}.${sideName} text out of bounds`);
        assert.ok(txt.y >= 5 && txt.y <= 92, `${spread.id}.${sideName} text Y out of bounds`);
      }
    }
  }
});

test("4. Rendered JournalSpreadCarousel hides demo chrome, renders independent A5 ruled pages, and isolates page content", () => {
  const React = require(path.join(frontendDir, "node_modules", "react"));
  const { renderToStaticMarkup } = require(path.join(frontendDir, "node_modules", "react-dom/server"));
  const { default: JournalSpreadCarousel } = loadTsxModule("src/components/ui/journal-spread-carousel.tsx");
  const { LANDING_JOURNAL_SPREADS } = loadTsxModule("src/data/landing-journal-spreads.ts");

  const html = renderToStaticMarkup(
    React.createElement(JournalSpreadCarousel, {
      spreads: LANDING_JOURNAL_SPREADS,
      initialIndex: 3,
      autoPlay: 4200,
      height: "100%",
      showChrome: false,
      ariaLabel: "Between Letters sample journals",
    })
  );

  // Demo chrome must be completely absent
  assert.equal(html.includes('class="jsc-top"'), false);
  assert.equal(html.includes('class="jsc-bar"'), false);
  for (const demoLabel of ["Spread view", "Grid view", "More options", "Share spread", "Delete spread", "Add a page"]) {
    assert.equal(html.includes(demoLabel), false, `Demo control leaked into landing carousel: ${demoLabel}`);
  }

  // Accessible region & initial center spread active
  assert.ok(html.includes('role="region"'));
  assert.ok(html.includes('aria-roledescription="carousel"'));
  assert.ok(html.includes('aria-label="Between Letters sample journals"'));
  assert.ok(html.includes("A little moment worth remembering, 4 of 8"));
  assert.ok(html.includes('data-i="3"'));

  // Physical A5 ruled pages (148 x 210 viewBox, 16 evenly spaced writing rules + top rule)
  const svgMatches = html.match(/viewBox="0 0 148 210"/g) ?? [];
  assert.equal(svgMatches.length, 16, "Expected 16 independent A5 ruled SVGs (2 pages x 8 spreads)");
  assert.ok(html.includes('class="jsc-cover-rim"'));
  assert.ok(html.includes('class="jsc-paper-stack"'));
  assert.ok(html.includes('class="jsc-paper-grain"'));
  assert.ok(html.includes('class="jsc-spine"'));
  assert.ok(html.includes('class="jsc-gutter"'));
  assert.ok(html.includes('class="jsc-shade"'));

  // Left and right page content stays isolated on its own page
  const spread4Marker = 'data-i="3"';
  const spread5Marker = 'data-i="4"';
  const s4Start = html.indexOf(spread4Marker);
  const s5Start = html.indexOf(spread5Marker);
  const spread4Html = html.slice(s4Start, s5Start);
  const rightSideIdx = spread4Html.indexOf('data-side="r"');
  const leftSideHtml = spread4Html.slice(0, rightSideIdx);
  const rightSideHtml = spread4Html.slice(rightSideIdx);

  assert.ok(leftSideHtml.includes("A little moment worth remembering."));
  assert.equal(rightSideHtml.includes("A little moment worth remembering."), false);
  assert.ok(rightSideHtml.includes("photo-golden-meadow.jpg"));
  assert.equal(leftSideHtml.includes("photo-golden-meadow.jpg"), false);
});

test("5. Carousel lifecycle, interaction safety, reduced motion, and landing page preservation invariants", () => {
  const carouselSrc = readSrc("src/components/ui/journal-spread-carousel.tsx");
  const landingSrc = readSrc("src/components/landing/BetweenLettersLanding.tsx");
  const showcaseSrc = readSrc("src/components/landing/LandingJournalShowcase.tsx");
  const landingCss = readSrc("src/components/landing/landing.css");

  // Observers, animation frames, reduced motion, passive wheel, and cleanup
  assert.ok(carouselSrc.includes("ResizeObserver"));
  assert.ok(carouselSrc.includes("ro.disconnect()"));
  assert.ok(carouselSrc.includes("IntersectionObserver"));
  assert.ok(carouselSrc.includes("io.disconnect()"));
  assert.ok(carouselSrc.includes("requestAnimationFrame"));
  assert.ok(carouselSrc.includes("cancelAnimationFrame(raf.current)"));
  assert.ok(carouselSrc.includes("prefers-reduced-motion: reduce"));
  assert.ok(carouselSrc.includes('addEventListener("wheel", onWheel, { passive: true })'));
  assert.ok(carouselSrc.includes('removeEventListener("wheel", onWheel)'));
  assert.ok(carouselSrc.includes("Math.abs(e.deltaX) <= Math.abs(e.deltaY)"));
  assert.ok(carouselSrc.includes("e.target !== e.currentTarget"));
  assert.ok(carouselSrc.includes("hoveredRef.current"));
  assert.ok(carouselSrc.includes("focusedRef.current"));

  // Landing page strictly preserves background, auth links, Try It Now, and guest entry flow
  assert.ok(landingSrc.includes("<LandingBackground"));
  assert.ok(landingSrc.includes("<LandingTitle"));
  assert.ok(landingSrc.includes("<LandingJournalShowcase ref={journalRef} />"));
  assert.ok(landingSrc.includes("<TryItNowButton"));
  assert.ok(landingSrc.includes('href="/login"'));
  assert.ok(landingSrc.includes('href="/login?mode=signup"'));
  assert.ok(landingSrc.includes("Log in"));
  assert.ok(landingSrc.includes("Sign up"));
  assert.ok(landingSrc.includes("GuestModeWelcomeScreen"));
  assert.ok(landingSrc.includes('router.replace("/my-desk")'));
  assert.equal(landingSrc.includes("<NotebookDisplay"), false);

  // LandingJournalShowcase binds directly to static data with showChrome={false}
  assert.ok(showcaseSrc.includes("LANDING_JOURNAL_SPREADS"));
  assert.ok(showcaseSrc.includes("showChrome={false}"));
  assert.ok(showcaseSrc.includes("initialIndex={3}"));

  // Layer ordering & responsive stage heights in landing.css
  assert.ok(landingCss.includes(".landing-background-layer"));
  assert.ok(landingCss.includes(".landing-auth-nav"));
  assert.ok(landingCss.includes(".landing-journal-showcase"));
  assert.ok(landingCss.includes(".landing-journal-stage"));
  assert.ok(landingCss.includes("@media (max-width: 1024px)"));
  assert.ok(landingCss.includes("@media (max-width: 768px)"));
  assert.ok(landingCss.includes("@media (max-width: 480px)"));
});
