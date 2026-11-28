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

const CANONICAL_CATEGORIES = [
  { category: "Daily Check-In", slug: "daily-check-in" },
  { category: "Deep Self-Discovery", slug: "deep-self-discovery" },
  { category: "Gratitude & Small Joys", slug: "gratitude-small-joys" },
  { category: "Goals & Next Chapters", slug: "goals-next-chapters" },
  { category: "Relationships & Connection", slug: "relationships-connection" },
  { category: "Work & Craft", slug: "work-craft" },
  { category: "Shadow Work & Hard Truths", slug: "shadow-work-hard-truths" },
  { category: "Memories & Nostalgia", slug: "memories-nostalgia" },
  { category: "Curiosity & Big Ideas", slug: "curiosity-big-ideas" },
  { category: "Lighthearted & Fun", slug: "lighthearted-fun" },
];

function loadPromptsModule() {
  const sourcePath = path.join(frontendDir, "src", "lib", "prompts.ts");
  const jsonPath = path.join(frontendDir, "src", "data", "prompts.json");
  const sourceCode = fs.readFileSync(sourcePath, "utf8");
  const jsonData = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

  const transpiled = ts.transpileModule(sourceCode, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const moduleObj = { exports: {} };
  const customRequire = (specifier) => {
    if (specifier === "../data/prompts.json") {
      return jsonData;
    }
    return require(specifier);
  };

  const fn = new Function("exports", "require", "module", transpiled.outputText);
  fn(moduleObj.exports, customRequire, moduleObj);
  return moduleObj.exports;
}

test("prompts.json matches source prompt/prompts.json and parses cleanly", () => {
  const sourceJsonPath = path.join(repoRoot, "prompt", "prompts.json");
  const frontendJsonPath = path.join(frontendDir, "src", "data", "prompts.json");

  const sourceRaw = fs.readFileSync(sourceJsonPath, "utf8");
  const frontendRaw = fs.readFileSync(frontendJsonPath, "utf8");

  assert.equal(frontendRaw, sourceRaw, "frontend/src/data/prompts.json must match prompt/prompts.json");
  const parsed = JSON.parse(frontendRaw);
  assert.ok(Array.isArray(parsed), "prompts.json root must be a JSON array");
});

test("prompts.json strictly satisfies all 100-prompt structural and content validations", () => {
  const jsonPath = path.join(frontendDir, "src", "data", "prompts.json");
  const records = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

  assert.equal(records.length, 100, "Dataset must contain exactly 100 prompt objects");

  const expectedMap = new Map(CANONICAL_CATEGORIES.map((c) => [c.slug, c.category]));
  const seenIds = new Set();
  const seenPromptStrings = new Set();
  const countsBySlug = new Map();

  records.forEach((record, idx) => {
    assert.equal(typeof record, "object");
    assert.notEqual(record, null);

    // Required fields & exact types
    assert.equal(typeof record.id, "number", `Record ${idx} id must be number`);
    assert.ok(Number.isInteger(record.id), `Record ${idx} id must be integer`);
    assert.equal(record.id, idx + 1, `Record ${idx} must have sequential id ${idx + 1}`);
    assert.equal(seenIds.has(record.id), false, `Duplicate id ${record.id}`);
    seenIds.add(record.id);

    assert.equal(typeof record.category, "string", `Record ${record.id} category must be string`);
    assert.equal(typeof record.slug, "string", `Record ${record.id} slug must be string`);
    assert.equal(typeof record.prompt, "string", `Record ${record.id} prompt must be string`);

    // Canonical category and slug association
    assert.ok(expectedMap.has(record.slug), `Unexpected slug "${record.slug}" on id ${record.id}`);
    assert.equal(
      record.category,
      expectedMap.get(record.slug),
      `Slug "${record.slug}" must map to "${expectedMap.get(record.slug)}" on id ${record.id}`
    );

    // Non-empty English text without duplicates or Portuguese text markers
    const trimmedPrompt = record.prompt.trim();
    assert.ok(trimmedPrompt.length > 10, `Prompt #${record.id} text is unexpectedly short or empty`);
    assert.equal(record.prompt, trimmedPrompt, `Prompt #${record.id} has leading/trailing whitespace`);
    assert.equal(
      /[ãõçàâêôúÁÀÂÃÊÍÓÔÕÚÇ]/.test(trimmedPrompt),
      false,
      `Prompt #${record.id} contains Portuguese diacritics`
    );
    assert.equal(
      /\b(você|hoje|amanhã|porque|minha|meu|seus|suas|para|sobre|como|quando|qual|quais)\b/i.test(
        trimmedPrompt
      ),
      false,
      `Prompt #${record.id} contains non-English Portuguese words`
    );
    assert.equal(seenPromptStrings.has(trimmedPrompt.toLowerCase()), false, `Duplicate prompt text on id ${record.id}`);
    seenPromptStrings.add(trimmedPrompt.toLowerCase());

    countsBySlug.set(record.slug, (countsBySlug.get(record.slug) || 0) + 1);
  });

  assert.equal(countsBySlug.size, 10, "Must contain exactly 10 distinct categories");
  for (const { slug } of CANONICAL_CATEGORIES) {
    assert.equal(countsBySlug.get(slug), 10, `Category "${slug}" must contain exactly 10 prompts`);
  }
});

test("shared prompt data layer retrieval & category filtering work deterministically", () => {
  const promptsLib = loadPromptsModule();

  const all = promptsLib.getAllPrompts();
  assert.equal(all.length, 100);
  assert.equal(promptsLib.getPromptCategories().length, 10);

  assert.equal(promptsLib.getPromptById(1)?.id, 1);
  assert.equal(promptsLib.getPromptById("100")?.id, 100);
  assert.equal(promptsLib.getPromptById(0), null);
  assert.equal(promptsLib.getPromptById(101), null);
  assert.equal(promptsLib.getPromptById("not-an-id"), null);
  assert.equal(promptsLib.getPromptById(null), null);

  assert.equal(promptsLib.getPromptsByCategory("all").length, 100);
  for (const { slug, category } of CANONICAL_CATEGORIES) {
    const items = promptsLib.getPromptsByCategory(slug);
    assert.equal(items.length, 10, `${slug} must yield 10 prompts`);
    assert.ok(items.every((item) => item.slug === slug && item.category === category));
    const meta = promptsLib.getCategoryMeta(slug);
    assert.equal(meta?.name, category);
    assert.equal(meta?.artwork, `/assets/inspirations/${slug}.svg`);
  }
  assert.deepEqual(promptsLib.getPromptsByCategory("non-existent-slug"), []);
});

test("getRandomPrompt excludes current & recent IDs, handles exhaustion, and never returns undefined", () => {
  const promptsLib = loadPromptsModule();
  const all = promptsLib.getAllPrompts();

  // Empty exclusions
  const first = promptsLib.getRandomPrompt([], () => 0);
  assert.ok(first && typeof first.id === "number");

  // Single exclusion
  for (let candidateId = 1; candidateId <= 10; candidateId++) {
    const picked = promptsLib.getRandomPrompt([candidateId], () => 0);
    assert.notEqual(picked.id, candidateId, "Must exclude currently displayed prompt");
  }

  // 99 exclusions -> forces remaining 1 prompt
  const except57 = all.filter((p) => p.id !== 57).map((p) => p.id);
  const onlyLeft = promptsLib.getRandomPrompt(except57, () => 0.9);
  assert.equal(onlyLeft.id, 57);

  // All 100 exhausted -> still returns valid prompt and avoids primary currentId (index 0)
  const allExhaustedWithCurrentFirst = [42, ...all.filter((p) => p.id !== 42).map((p) => p.id)];
  const fallbackPick = promptsLib.getRandomPrompt(allExhaustedWithCurrentFirst, () => 0);
  assert.ok(fallbackPick && typeof fallbackPick.id === "number");
  assert.notEqual(fallbackPick.id, 42, "Fallback must avoid repeating the primary current prompt");
});

test("getDailyPrompt is deterministic per local calendar date and rotates without repeats across 100 days", () => {
  const promptsLib = loadPromptsModule();

  const morning = new Date(2026, 10, 28, 7, 15, 0);
  const night = new Date(2026, 10, 28, 23, 59, 59);
  const morningPrompt = promptsLib.getDailyPrompt(morning);
  const nightPrompt = promptsLib.getDailyPrompt(night);
  assert.equal(morningPrompt.id, nightPrompt.id, "Same calendar day must always return the same daily prompt");
  assert.equal(promptsLib.getLocalDateKey(morning), "2026-11-28");

  const seen100Days = new Set();
  let previousId = null;
  for (let offset = 0; offset < 100; offset++) {
    const dayDate = new Date(2026, 0, 1 + offset, 12, 0, 0);
    const p = promptsLib.getDailyPrompt(dayDate);
    assert.ok(p && typeof p.id === "number");
    assert.notEqual(p.id, previousId, `Day offset ${offset} must not repeat previous day's prompt`);
    seen100Days.add(p.id);
    previousId = p.id;
  }
  assert.equal(seen100Days.size, 100, "100 consecutive days must cover all 100 unique prompts");
});

test("buildJournalWritePromptHref builds Writing Mode Journal links only for valid prompt IDs", () => {
  const promptsLib = loadPromptsModule();

  assert.equal(promptsLib.buildJournalWritePromptHref(1), "/journal?prompt=1&mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref("42"), "/journal?prompt=42&mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(100), "/journal?prompt=100&mode=write");

  assert.equal(promptsLib.buildJournalWritePromptHref(0), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(101), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref("abc"), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(null), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(undefined), "/journal?mode=write");
});
