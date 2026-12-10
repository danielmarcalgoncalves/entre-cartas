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

function transpileAndLoad(relPath, mocks = {}) {
  const fullPath = path.join(frontendDir, relPath);
  const sourceCode = fs.readFileSync(fullPath, "utf8");
  const transpiled = ts.transpileModule(sourceCode, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const moduleObj = { exports: {} };
  const customRequire = (specifier) => {
    if (specifier in mocks) return mocks[specifier];
    return require(specifier);
  };
  const fn = new Function("exports", "require", "module", transpiled.outputText);
  fn(moduleObj.exports, customRequire, moduleObj);
  return moduleObj.exports;
}

function loadModules() {
  const jsonPath = path.join(frontendDir, "src", "data", "prompts.json");
  const jsonData = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const promptsLib = transpileAndLoad("src/lib/prompts.ts", {
    "../data/prompts.json": jsonData,
  });
  const visualsLib = transpileAndLoad("src/lib/prompt-category-visuals.ts", {
    "./prompts": promptsLib,
  });
  return { promptsData: jsonData, promptsLib, visualsLib };
}

function relativeLuminance(hex) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

test("all 10 canonical slugs from prompts.json exist in PROMPT_CATEGORY_VISUALS with unique primary colors", () => {
  const { promptsData, promptsLib, visualsLib } = loadModules();
  const canonicalSlugs = [...new Set(promptsData.map((p) => p.slug))];
  assert.equal(canonicalSlugs.length, 10);

  const primaryColors = new Set();
  for (const slug of canonicalSlugs) {
    const visual = visualsLib.PROMPT_CATEGORY_VISUALS[slug];
    assert.ok(visual, `Missing visual config for slug "${slug}"`);
    assert.equal(visual.slug, slug);
    assert.equal(
      visual.name,
      promptsLib.getCategoryMeta(slug)?.name,
      `Name mismatch for "${slug}"`
    );
    assert.ok(!primaryColors.has(visual.primaryColor), `Duplicate primaryColor ${visual.primaryColor}`);
    primaryColors.add(visual.primaryColor);
  }
  assert.equal(primaryColors.size, 10);
});

test("prompts.ts PROMPT_CATEGORIES accent colors stay synchronized with centralized visuals", () => {
  const { promptsLib, visualsLib } = loadModules();
  for (const cat of promptsLib.getPromptCategories()) {
    const visual = visualsLib.getPromptCategoryVisual(cat.slug);
    assert.equal(
      cat.accent,
      visual.accentColor,
      `Accent mismatch for ${cat.slug}: prompts.ts=${cat.accent}, visuals=${visual.accentColor}`
    );
  }
});

test("unknown, empty, or missing category slugs resolve safely to NEUTRAL_PROMPT_VISUAL", () => {
  const { visualsLib } = loadModules();
  const neutral = visualsLib.NEUTRAL_PROMPT_VISUAL;
  assert.equal(neutral.slug, "neutral");

  for (const input of [null, undefined, "", "   ", "non-existent", "custom-prompt"]) {
    assert.deepEqual(
      visualsLib.getPromptCategoryVisual(input),
      neutral,
      `Expected neutral visual for input ${String(input)}`
    );
  }
});

test("getPromptCategoryCssVars returns complete non-empty CSS custom property maps", () => {
  const { promptsLib, visualsLib } = loadModules();
  const requiredVars = [
    "--pc-primary",
    "--pc-secondary",
    "--pc-tertiary",
    "--pc-accent",
    "--pc-border",
    "--pc-cover-text",
    "--pc-cover-muted",
    "--pc-cover-pill-bg",
    "--pc-cover-pill-border",
    "--pc-surface-start",
    "--pc-surface-end",
    "--pc-surface-border",
    "--pc-surface-text",
    "--pc-surface-muted",
    "--pc-pill-bg",
    "--pc-pill-border",
    "--pc-pill-text",
    "--pc-action-start",
    "--pc-action-end",
    "--pc-action-text",
    "--pc-deco",
  ];

  const slugs = [
    ...promptsLib.getPromptCategories().map((c) => c.slug),
    null,
    "unknown-slug",
  ];
  for (const slug of slugs) {
    const vars = visualsLib.getPromptCategoryCssVars(slug);
    for (const key of requiredVars) {
      assert.ok(
        typeof vars[key] === "string" && vars[key].trim().length > 0,
        `Missing CSS var ${key} for ${String(slug)}`
      );
    }
  }
});

test("all 10 category SVG cover files exist, are valid SVGs, and embed their category primary color", () => {
  const { promptsLib, visualsLib } = loadModules();
  for (const cat of promptsLib.getPromptCategories()) {
    const svgPath = path.join(frontendDir, "public", cat.artwork.replace(/^\//, ""));
    assert.ok(fs.existsSync(svgPath), `Missing SVG artwork at ${svgPath}`);
    const content = fs.readFileSync(svgPath, "utf8");
    assert.ok(content.includes("<svg"), `${cat.slug}.svg must start with valid <svg tag`);
    assert.ok(content.includes('viewBox="0 0 640 820"'), `${cat.slug}.svg must preserve 640x820 viewBox`);
    const visual = visualsLib.getPromptCategoryVisual(cat.slug);
    assert.ok(
      content.toLowerCase().includes(visual.primaryColor.toLowerCase()),
      `${cat.slug}.svg must include its primaryColor ${visual.primaryColor}`
    );
  }
});

test("all 10 category palettes plus neutral meet WCAG AA >= 4.5:1 text contrast on cover and reading surfaces", () => {
  const { promptsLib, visualsLib } = loadModules();
  const visuals = [
    ...promptsLib.getPromptCategories().map((c) => visualsLib.getPromptCategoryVisual(c.slug)),
    visualsLib.NEUTRAL_PROMPT_VISUAL,
  ];

  for (const v of visuals) {
    assert.ok(
      contrastRatio(v.coverTextColor, v.primaryColor) >= 4.5,
      `${v.slug}: coverTextColor vs primaryColor contrast too low`
    );
    assert.ok(
      contrastRatio(v.coverTextColor, v.secondaryColor) >= 4.5,
      `${v.slug}: coverTextColor vs secondaryColor contrast too low`
    );
    assert.ok(
      contrastRatio(v.coverMutedText, v.primaryColor) >= 4.5,
      `${v.slug}: coverMutedText vs primaryColor contrast too low`
    );
    assert.ok(
      contrastRatio(v.surfaceText, v.surfaceBgStart) >= 4.5,
      `${v.slug}: surfaceText vs surfaceBgStart contrast too low`
    );
    assert.ok(
      contrastRatio(v.surfaceText, v.surfaceBgEnd) >= 4.5,
      `${v.slug}: surfaceText vs surfaceBgEnd contrast too low`
    );
    assert.ok(
      contrastRatio(v.pillText, v.surfaceBgEnd) >= 4.5,
      `${v.slug}: pillText vs surfaceBgEnd contrast too low`
    );
    assert.ok(
      contrastRatio(v.actionText, v.actionBgStart) >= 4.5,
      `${v.slug}: actionText vs actionBgStart contrast too low`
    );
    assert.ok(
      contrastRatio(v.actionText, v.actionBgEnd) >= 4.5,
      `${v.slug}: actionText vs actionBgEnd contrast too low`
    );
  }
});
