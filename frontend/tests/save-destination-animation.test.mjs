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

function loadAnimationModule() {
  const sourcePath = path.join(frontendDir, "src", "lib", "save-destination-animation.ts");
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

test("buildSaveSuccessMessage distinguishes page and cover and includes exact Journal name", () => {
  const { buildSaveSuccessMessage } = loadAnimationModule();

  assert.equal(
    buildSaveSuccessMessage("page", "Autumn Reflections"),
    "Your page was saved in Autumn Reflections. You can find your Journal in My Collection."
  );

  assert.equal(
    buildSaveSuccessMessage("cover", "Autumn Reflections"),
    "The cover of Autumn Reflections was saved successfully. You can find your Journal in My Collection."
  );

  assert.equal(
    buildSaveSuccessMessage("page", "   "),
    "Your page was saved in your Journal. You can find your Journal in My Collection."
  );
});

test("decideSaveAnimationMode implements independent 3-context first-save table", () => {
  const { decideSaveAnimationMode, DEFAULT_SAVE_ANIMATION_STATE } = loadAnimationModule();

  let state = { ...DEFAULT_SAVE_ANIMATION_STATE };

  // 1. First save in Page Edit Mode -> full animation
  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalPageEditMode",
      state,
      prefersReducedMotion: false,
    }),
    "first-full"
  );
  state = { ...state, journalPageEditMode: true };

  // 2. Second save in Page Edit Mode -> highlight only
  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalPageEditMode",
      state,
      prefersReducedMotion: false,
    }),
    "subsequent-highlight"
  );

  // 3. First save in Writing Mode -> full animation independently
  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalWritingMode",
      state,
      prefersReducedMotion: false,
    }),
    "first-full"
  );
  state = { ...state, journalWritingMode: true };

  // 4. First save in Cover Edit Mode -> full animation independently
  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalCoverEditMode",
      state,
      prefersReducedMotion: false,
    }),
    "first-full"
  );
  state = { ...state, journalCoverEditMode: true };

  // 5 & 6. Subsequent saves in Cover Edit Mode & Writing Mode -> highlight only
  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalCoverEditMode",
      state,
      prefersReducedMotion: false,
    }),
    "subsequent-highlight"
  );
  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalWritingMode",
      state,
      prefersReducedMotion: false,
    }),
    "subsequent-highlight"
  );
});

test("decideSaveAnimationMode disables animations in guest/unauthenticated mode and respects reduced motion", () => {
  const { decideSaveAnimationMode, DEFAULT_SAVE_ANIMATION_STATE } = loadAnimationModule();

  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: false,
      isGuestMode: true,
      context: "journalPageEditMode",
      state: DEFAULT_SAVE_ANIMATION_STATE,
      prefersReducedMotion: false,
    }),
    "none"
  );

  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: true,
      context: "journalWritingMode",
      state: DEFAULT_SAVE_ANIMATION_STATE,
      prefersReducedMotion: false,
    }),
    "none"
  );

  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalCoverEditMode",
      state: DEFAULT_SAVE_ANIMATION_STATE,
      prefersReducedMotion: true,
    }),
    "first-reduced"
  );

  assert.equal(
    decideSaveAnimationMode({
      isAuthenticated: true,
      isGuestMode: false,
      context: "journalCoverEditMode",
      state: { ...DEFAULT_SAVE_ANIMATION_STATE, journalCoverEditMode: true },
      prefersReducedMotion: true,
    }),
    "subsequent-reduced"
  );
});

test("timing constants configure 2000ms particle flight, highlight, and notification durations", () => {
  const {
    PARTICLE_FLIGHT_DURATION,
    COLLECTION_HIGHLIGHT_DURATION,
    COLLECTION_WIGGLE_DURATION,
    SAVE_NOTIFICATION_DURATION,
  } = loadAnimationModule();

  assert.equal(PARTICLE_FLIGHT_DURATION, 2000);
  assert.equal(COLLECTION_HIGHLIGHT_DURATION, 2000);
  assert.equal(COLLECTION_WIGGLE_DURATION, 400);
  assert.equal(SAVE_NOTIFICATION_DURATION, 2000);
});

test("curved flight trajectory and cubic-bezier easing stay smooth and continuous over 2000ms", () => {
  const { computeCurvedFlightPoint, evaluateCubicBezierEase } = loadAnimationModule();

  assert.equal(evaluateCubicBezierEase(0), 0);
  assert.equal(evaluateCubicBezierEase(1), 1);

  const samples = [0, 0.25, 0.5, 0.75, 1].map((t) => evaluateCubicBezierEase(t));
  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i] > samples[i - 1], "easing increases strictly without stalling");
    assert.ok(samples[i] >= 0 && samples[i] <= 1, "easing stays in [0, 1] without overshoot");
  }
  assert.ok(
    samples[1] > 0.15 && samples[1] < 0.45 && samples[2] > 0.5 && samples[2] < 0.85,
    "flight glides across the full 2s duration instead of rushing early"
  );

  const origin = { x: 1180, y: 840 };
  const dest = { x: 124, y: 248 };

  const start = computeCurvedFlightPoint(origin, dest, 0);
  const mid = computeCurvedFlightPoint(origin, dest, 0.5);
  const end = computeCurvedFlightPoint(origin, dest, 1);

  assert.deepEqual(start, origin);
  assert.deepEqual(end, dest);
  // Arc control point lifts upward (smaller y than linear midpoint)
  const linearMidY = (origin.y + dest.y) / 2;
  assert.ok(mid.y < linearMidY, "quadratic curve arches upward above straight line");
});

test("isRectVisibleInViewport and getRectCenter detect off-screen vs visible sidebar targets", () => {
  const { isRectVisibleInViewport, getRectCenter } = loadAnimationModule();

  const collapsedSidebarIcon = { left: 10, top: 210, right: 62, bottom: 252, width: 52, height: 42 };
  assert.equal(isRectVisibleInViewport(collapsedSidebarIcon, 1280, 800), true);
  assert.deepEqual(getRectCenter(collapsedSidebarIcon), { x: 36, y: 231 });

  const offscreenDrawer = { left: -280, top: 210, right: -12, bottom: 252, width: 268, height: 42 };
  assert.equal(isRectVisibleInViewport(offscreenDrawer, 390, 844), false);

  const hiddenDisplayNone = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  assert.equal(isRectVisibleInViewport(hiddenDisplayNone, 390, 844), false);
  assert.equal(getRectCenter(hiddenDisplayNone), null);
});

test("getSaveAnimationStorageKey and mergeSaveAnimationStates isolate users and preserve markers", () => {
  const { getSaveAnimationStorageKey, mergeSaveAnimationStates } = loadAnimationModule();

  assert.notEqual(getSaveAnimationStorageKey(1), getSaveAnimationStorageKey(2));
  assert.ok(getSaveAnimationStorageKey(1).startsWith("entre-cartas:"));

  assert.deepEqual(
    mergeSaveAnimationStates(
      { journalPageEditMode: true, journalWritingMode: false, journalCoverEditMode: false },
      { journalPageEditMode: false, journalWritingMode: true, journalCoverEditMode: false }
    ),
    { journalPageEditMode: true, journalWritingMode: true, journalCoverEditMode: false }
  );
});

function createMockClock() {
  let nowMs = 0;
  let nextHandle = 1;
  const tasks = new Map();

  return {
    clock: {
      now: () => nowMs,
      setTimeout: (cb, ms) => {
        const id = nextHandle++;
        tasks.set(id, { fireAt: nowMs + ms, cb });
        return id;
      },
      clearTimeout: (id) => {
        tasks.delete(id);
      },
    },
    advanceBy(ms) {
      const target = nowMs + ms;
      while (true) {
        let earliest = null;
        for (const [id, task] of tasks.entries()) {
          if (task.fireAt <= target && (!earliest || task.fireAt < earliest.fireAt)) {
            earliest = { id, ...task };
          }
        }
        if (!earliest) break;
        tasks.delete(earliest.id);
        nowMs = earliest.fireAt;
        earliest.cb();
      }
      nowMs = target;
    },
    pendingCount: () => tasks.size,
  };
}

test("createPausableTimer pauses at 800ms, stays alive while hovered, and resumes exact 1200ms remaining", () => {
  const { createPausableTimer, SAVE_NOTIFICATION_DURATION } = loadAnimationModule();
  const sim = createMockClock();
  const timer = createPausableTimer(sim.clock);

  let expiredAt = null;
  timer.start(SAVE_NOTIFICATION_DURATION, () => {
    expiredAt = sim.clock.now();
  });

  // Notification visible for 800ms
  sim.advanceBy(800);
  assert.equal(expiredAt, null);
  assert.equal(timer.getRemainingMs(), 1200);

  // Pointer enters notification -> timer pauses
  const remainingOnPause = timer.pause();
  assert.equal(remainingOnPause, 1200);
  assert.equal(timer.isPaused(), true);

  // Hover continuously for 5000ms -> must NOT disappear
  sim.advanceBy(5000);
  assert.equal(expiredAt, null);
  assert.equal(timer.getRemainingMs(), 1200);

  // Pointer leaves -> resumes remaining 1200ms (does NOT restart to 2000ms)
  const resumedRemaining = timer.resume();
  assert.equal(resumedRemaining, 1200);
  assert.equal(timer.isPaused(), false);

  sim.advanceBy(1199);
  assert.equal(expiredAt, null);

  sim.advanceBy(1);
  assert.equal(expiredAt, 800 + 5000 + 1200);
  assert.equal(timer.isActive(), false);
});

test("createPausableTimer handles multiple hover cycles and prevents stale replacement timers", () => {
  const { createPausableTimer } = loadAnimationModule();
  const sim = createMockClock();
  const timer = createPausableTimer(sim.clock);

  const fired = [];
  timer.start(2000, () => fired.push("first"));
  sim.advanceBy(500);
  timer.pause();
  sim.advanceBy(1000);
  timer.resume();
  sim.advanceBy(700); // 1200ms elapsed total, 800ms remaining
  assert.equal(timer.getRemainingMs(), 800);

  // Replaced by newer notification before first expires
  timer.start(2000, () => fired.push("second"));
  sim.advanceBy(1999);
  assert.deepEqual(fired, []);
  sim.advanceBy(1);
  assert.deepEqual(fired, ["second"]);
  assert.equal(sim.pendingCount(), 0);
});

test("createPausableTimer respects real wall-clock pause and resume timing", async () => {
  const { createPausableTimer } = loadAnimationModule();
  const timer = createPausableTimer();

  let fired = false;
  timer.start(160, () => {
    fired = true;
  });

  await new Promise((r) => setTimeout(r, 60));
  const rem = timer.pause();
  assert.ok(rem > 0 && rem <= 120, `expected remaining <= 120ms, got ${rem}`);

  // Wait longer than initial 160ms while paused — must stay alive
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(fired, false);

  timer.resume();
  await new Promise((r) => setTimeout(r, rem + 60));
  assert.equal(fired, true);
});
