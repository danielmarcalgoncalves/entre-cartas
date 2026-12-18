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

function loadDailyPromptClockModule(promptsModule) {
  const sourcePath = path.join(frontendDir, "src", "lib", "daily-prompt-clock.ts");
  const sourceCode = fs.readFileSync(sourcePath, "utf8");

  const transpiled = ts.transpileModule(sourceCode, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const moduleObj = { exports: {} };
  const customRequire = (specifier) => {
    if (specifier === "./prompts") {
      return promptsModule;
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

test("global 100-day prompt rotation visits all 10 categories in order per 10-day block without repeats until day 101", () => {
  const promptsLib = loadPromptsModule();
  const cycleStartMs = Date.parse(promptsLib.GLOBAL_DAILY_PROMPT_CYCLE_START_UTC);
  assert.ok(Number.isFinite(cycleStartMs), "GLOBAL_DAILY_PROMPT_CYCLE_START_UTC must be valid ISO UTC");
  assert.equal(promptsLib.GLOBAL_DAILY_PROMPT_CYCLE_START_MS, cycleStartMs);

  const seenPromptIds = new Set();
  const categoryUseCount = new Map();
  const dayPrompts = [];

  for (let dayOffset = 0; dayOffset < 100; dayOffset++) {
    const dayDate = new Date(cycleStartMs + dayOffset * 86_400_000 + 12 * 3_600_000);
    const p = promptsLib.getDailyPrompt(dayDate);
    assert.ok(p && typeof p.id === "number", `Day ${dayOffset + 1} must resolve a valid prompt`);

    const expectedCategory = CANONICAL_CATEGORIES[dayOffset % 10];
    assert.equal(
      p.slug,
      expectedCategory.slug,
      `Day ${dayOffset + 1} must use category "${expectedCategory.slug}", got "${p.slug}"`
    );
    assert.equal(
      p.category,
      expectedCategory.category,
      `Day ${dayOffset + 1} must match canonical category name "${expectedCategory.category}"`
    );

    const expectedPromptInCategory = promptsLib.getPromptsByCategory(expectedCategory.slug)[
      Math.floor(dayOffset / 10)
    ];
    assert.equal(
      p.id,
      expectedPromptInCategory.id,
      `Day ${dayOffset + 1} must select prompt index ${Math.floor(dayOffset / 10)} in "${expectedCategory.slug}"`
    );

    assert.equal(
      seenPromptIds.has(p.id),
      false,
      `Prompt #${p.id} repeated early on day ${dayOffset + 1}`
    );
    seenPromptIds.add(p.id);
    categoryUseCount.set(p.slug, (categoryUseCount.get(p.slug) || 0) + 1);
    dayPrompts.push(p);
  }

  // Every 10-day cycle contains each category exactly once in order
  for (let block = 0; block < 10; block++) {
    const blockSlugs = dayPrompts.slice(block * 10, block * 10 + 10).map((p) => p.slug);
    assert.deepEqual(
      blockSlugs,
      CANONICAL_CATEGORIES.map((c) => c.slug),
      `10-day block ${block + 1} must visit all 10 categories in exact canonical order`
    );
  }

  // All 100 unique prompts used once, each category 10 times
  assert.equal(seenPromptIds.size, 100, "First 100 days must cover all 100 unique prompts");
  for (const { slug } of CANONICAL_CATEGORIES) {
    assert.equal(categoryUseCount.get(slug), 10, `Category "${slug}" must appear 10 times in 100 days`);
  }

  // Day 100 (dayOffset=99) -> 10th prompt of Lighthearted & Fun (#100)
  // Day 101 (dayOffset=100) -> restarts at Day 1 (#1, Daily Check-In)
  const day100 = promptsLib.getDailyPrompt(new Date(cycleStartMs + 99 * 86_400_000));
  const day101 = promptsLib.getDailyPrompt(new Date(cycleStartMs + 100 * 86_400_000));
  assert.equal(day100.slug, "lighthearted-fun");
  assert.equal(day100.id, 100);
  assert.equal(day101.id, dayPrompts[0].id, "Day 101 must restart from the first prompt");
  assert.equal(day101.slug, "daily-check-in");
});

test("getDailyPrompt uses UTC midnight boundaries and produces identical prompts across browser timezones", () => {
  const promptsLib = loadPromptsModule();
  const cycleStartMs = promptsLib.GLOBAL_DAILY_PROMPT_CYCLE_START_MS;

  // Transition across UTC Day 10 (index 9) -> UTC Day 11 (index 10)
  const beforeDay11Midnight = new Date(cycleStartMs + 10 * 86_400_000 - 1);
  const exactDay11Midnight = new Date(cycleStartMs + 10 * 86_400_000);
  const afterDay11Midnight = new Date(cycleStartMs + 10 * 86_400_000 + 1);

  assert.equal(promptsLib.getUtcDateKey(beforeDay11Midnight), "2026-01-10");
  assert.equal(promptsLib.getUtcDateKey(exactDay11Midnight), "2026-01-11");
  assert.equal(promptsLib.getUtcDateKey(afterDay11Midnight), "2026-01-11");

  const day10Prompt = promptsLib.getDailyPrompt(beforeDay11Midnight);
  const day11AtMidnight = promptsLib.getDailyPrompt(exactDay11Midnight);
  const day11AfterMidnight = promptsLib.getDailyPrompt(afterDay11Midnight);

  assert.equal(day10Prompt.slug, "lighthearted-fun");
  assert.equal(day11AtMidnight.slug, "daily-check-in");
  assert.equal(day11AtMidnight.id, 2);
  assert.equal(day11AfterMidnight.id, day11AtMidnight.id);

  // Transition Days 99 -> 100 -> 101 at exact UTC midnight
  const day99Ms = cycleStartMs + 98 * 86_400_000;
  const day100Ms = cycleStartMs + 99 * 86_400_000;
  const day101Ms = cycleStartMs + 100 * 86_400_000;
  assert.equal(promptsLib.getDailyPrompt(new Date(day99Ms)).slug, "curiosity-big-ideas");
  assert.equal(promptsLib.getDailyPrompt(new Date(day100Ms - 1)).id, 90);
  assert.equal(promptsLib.getDailyPrompt(new Date(day100Ms)).id, 100);
  assert.equal(promptsLib.getDailyPrompt(new Date(day101Ms - 1)).id, 100);
  assert.equal(promptsLib.getDailyPrompt(new Date(day101Ms)).id, 1);

  // Identical UTC instant expressed with different timezone offsets yields the exact same prompt
  const tzInstants = [
    "2026-12-15T23:30:00.000Z",
    "2026-12-15T20:30:00.000-03:00",
    "2026-12-15T11:30:00.000-12:00",
    "2026-12-16T08:30:00.000+09:00",
    "2026-12-16T13:30:00.000+14:00",
  ];
  const resolvedIds = tzInstants.map((iso) => promptsLib.getDailyPrompt(new Date(iso)).id);
  assert.ok(
    resolvedIds.every((id) => id === resolvedIds[0]),
    "Different timezone representations of the same UTC instant must yield identical prompt"
  );

  // Refresh / multiple reads at same UTC day across different accounts produce identical result
  assert.equal(
    promptsLib.getDailyPrompt(new Date("2026-12-15T00:00:00.000Z")).id,
    promptsLib.getDailyPrompt(new Date("2026-12-15T23:59:59.999Z")).id
  );
});

test("daily-prompt-clock computes server UTC offset, schedules UTC midnight refresh, re-arms, and cleans up", () => {
  const promptsLib = loadPromptsModule();
  const clockLib = loadDailyPromptClockModule(promptsLib);

  const clientNow = Date.parse("2026-12-15T23:59:50.000Z");
  const serverIso = "2026-12-15T23:59:55.000Z";
  const offset = clockLib.computeServerClockOffset(serverIso, clientNow);
  assert.equal(offset, 5000);
  assert.equal(
    clockLib.getAuthoritativeUtcNow(offset, clientNow).toISOString(),
    serverIso
  );
  assert.equal(clockLib.computeServerClockOffset("invalid", clientNow), 0);

  // Simulated fake timer across two consecutive UTC midnight boundaries
  let simulatedNowMs = Date.parse("2026-12-15T23:59:58.000Z");
  const scheduled = [];
  const cleared = [];
  let boundaryCalls = 0;

  const dispose = clockLib.scheduleNextUtcMidnightRefresh({
    getNow: () => new Date(simulatedNowMs),
    onBoundary: () => {
      boundaryCalls += 1;
    },
    bufferMs: 150,
    setTimeoutFn: (cb, ms) => {
      const id = scheduled.length + 1;
      scheduled.push({ id, cb, ms });
      return id;
    },
    clearTimeoutFn: (id) => {
      cleared.push(id);
    },
  });

  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ms, 2150, "Must schedule 2000ms + 150ms buffer until 00:00 UTC");

  // Simulate crossing UTC midnight
  simulatedNowMs += scheduled[0].ms;
  scheduled[0].cb();
  assert.equal(boundaryCalls, 1);
  assert.equal(scheduled.length, 2, "Must re-arm automatically for the following UTC day");
  assert.equal(scheduled[1].ms, 86_400_000, "Second schedule must target next UTC midnight (~24h)");

  // Dispose cancels active timer and ignores late callbacks
  dispose();
  assert.deepEqual(cleared, [2]);
  scheduled[1].cb();
  assert.equal(boundaryCalls, 1, "Disposed schedule must not invoke onBoundary");
});

test("buildJournalWritePromptHref builds Writing Mode Journal links with optional notebook and next-blank target", () => {
  const promptsLib = loadPromptsModule();

  assert.equal(promptsLib.buildJournalWritePromptHref(1), "/journal?prompt=1&mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref("42"), "/journal?prompt=42&mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(100), "/journal?prompt=100&mode=write");

  assert.equal(
    promptsLib.buildJournalWritePromptHref(15, {
      notebookId: "caderno-abc",
      target: "next-blank",
    }),
    "/journal?prompt=15&mode=write&notebook=caderno-abc&target=next-blank"
  );
  assert.equal(
    promptsLib.buildJournalWritePromptHref(15, {
      notebookId: "caderno-abc",
      pageIndex: 2,
    }),
    "/journal?prompt=15&mode=write&notebook=caderno-abc&page=2"
  );

  assert.equal(promptsLib.buildJournalWritePromptHref(0), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(101), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref("abc"), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(null), "/journal?mode=write");
  assert.equal(promptsLib.buildJournalWritePromptHref(undefined), "/journal?mode=write");
});
