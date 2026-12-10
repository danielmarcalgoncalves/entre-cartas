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
          if (
            task.fireAt <= target &&
            (!earliest ||
              task.fireAt < earliest.fireAt ||
              (task.fireAt === earliest.fireAt && id < earliest.id))
          ) {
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
    now: () => nowMs,
    pendingCount: () => tasks.size,
  };
}

test("1. Fast application initialization (<500ms) executes full >= 3000ms choreography", () => {
  const { createLoadingScreenController, LOADING_TIMING } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  const history = [];
  let completedAt = null;

  const controller = createLoadingScreenController({
    clock: sim.clock,
    onChange: (snap) => {
      const prev = history[history.length - 1];
      if (!prev || prev.phase !== snap.phase) {
        history.push({ at: sim.now(), phase: snap.phase, visible: snap.isVisible });
      }
    },
    onComplete: () => {
      completedAt = sim.now();
    },
  });

  assert.equal(controller.start({ kind: "session-restore" }), true);
  assert.equal(controller.getSnapshot().phase, "drawing");
  assert.equal(controller.getSnapshot().isVisible, true);

  // App finishes loading quickly at 400ms
  sim.advanceBy(400);
  controller.setAppReady(true);
  assert.equal(controller.getSnapshot().phase, "drawing");
  assert.equal(controller.getSnapshot().isVisible, true);

  // Still drawing at 1599ms; transitions to holding at 1600ms
  sim.advanceBy(1199);
  assert.equal(controller.getSnapshot().phase, "drawing");
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "holding");

  // Signature holds until 2100ms, then begins erasing
  sim.advanceBy(499);
  assert.equal(controller.getSnapshot().phase, "holding");
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "erasing");

  // Curtain does NOT begin before 400ms erasure finishes (at 2500ms)
  sim.advanceBy(399);
  assert.equal(controller.getSnapshot().phase, "erasing");
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "curtain");
  assert.equal(controller.getSnapshot().isVisible, true);

  // Overlay stays mounted throughout 500ms curtain lift, then unmounts at 3000ms
  sim.advanceBy(499);
  assert.equal(controller.getSnapshot().phase, "curtain");
  assert.equal(controller.getSnapshot().isVisible, true);
  sim.advanceBy(1);

  assert.equal(controller.getSnapshot().phase, "complete");
  assert.equal(controller.getSnapshot().isVisible, false);
  assert.equal(completedAt, LOADING_TIMING.MIN_TOTAL_MS);
  assert.equal(completedAt, 3000);
  assert.equal(sim.pendingCount(), 0);

  const phases = history.map((h) => h.phase);
  assert.deepEqual(phases, ["drawing", "holding", "erasing", "curtain", "complete"]);
});

test("2 & 3. Delayed initialization (>3s) keeps completed signature visible without restarting drawing", () => {
  const { createLoadingScreenController } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  const phaseTransitions = [];

  const controller = createLoadingScreenController({
    clock: sim.clock,
    onChange: (snap) => phaseTransitions.push({ at: sim.now(), phase: snap.phase }),
  });

  controller.start({ kind: "login" });

  // Signature finishes drawing at 1600ms, enters holding
  sim.advanceBy(1600);
  assert.equal(controller.getSnapshot().phase, "holding");

  // At 2100ms, app is still loading -> enters waiting state (never starts erasing!)
  sim.advanceBy(500);
  assert.equal(controller.getSnapshot().phase, "waiting");
  assert.equal(controller.getSnapshot().isVisible, true);

  // Wait for 2400ms more (total 4500ms elapsed)
  sim.advanceBy(2400);
  assert.equal(controller.getSnapshot().phase, "waiting");
  assert.equal(controller.getSnapshot().isVisible, true);

  // Drawing only happened once at t=0
  const drawingEntries = phaseTransitions.filter((p) => p.phase === "drawing");
  assert.equal(drawingEntries.length, 1);

  // App becomes ready at 4500ms -> immediately starts erasing
  controller.setAppReady(true);
  assert.equal(controller.getSnapshot().phase, "erasing");

  // 400ms erase -> 4900ms curtain
  sim.advanceBy(399);
  assert.equal(controller.getSnapshot().phase, "erasing");
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "curtain");

  // 500ms curtain -> 5400ms complete
  sim.advanceBy(499);
  assert.equal(controller.getSnapshot().isVisible, true);
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "complete");
  assert.equal(controller.getSnapshot().isVisible, false);
  assert.equal(sim.now(), 5400);
});

test("4 & 5. Readiness during holding respects 2100ms hold and strict phase sequencing", () => {
  const { createLoadingScreenController } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  const controller = createLoadingScreenController({ clock: sim.clock });

  controller.start({ kind: "oauth" });
  sim.advanceBy(1800);
  assert.equal(controller.getSnapshot().phase, "holding");

  controller.setAppReady(true);
  // Still holding until 2100ms
  assert.equal(controller.getSnapshot().phase, "holding");
  sim.advanceBy(299);
  assert.equal(controller.getSnapshot().phase, "holding");
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "erasing");
  sim.advanceBy(400);
  assert.equal(controller.getSnapshot().phase, "curtain");
  sim.advanceBy(500);
  assert.equal(controller.getSnapshot().phase, "complete");
});

test("6. Repeated readiness updates and duplicate starts do not spawn duplicate sequences", () => {
  const { createLoadingScreenController } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  let completeCalls = 0;
  const controller = createLoadingScreenController({
    clock: sim.clock,
    onComplete: () => {
      completeCalls += 1;
    },
  });

  assert.equal(controller.start({ kind: "session-restore" }), true);
  assert.equal(controller.getSnapshot().sessionId, 1);

  // Duplicate start while active is ignored
  sim.advanceBy(200);
  assert.equal(controller.start({ kind: "login" }), false);
  assert.equal(controller.getSnapshot().sessionId, 1);
  assert.equal(controller.getSnapshot().entryKind, "session-restore");

  // Repeated setAppReady(true) calls are strictly idempotent
  controller.setAppReady(true);
  controller.setAppReady(true);
  controller.setAppReady(true);

  sim.advanceBy(2800);
  assert.equal(controller.getSnapshot().phase, "complete");
  assert.equal(completeCalls, 1);
  assert.equal(sim.pendingCount(), 0);
});

test("7. Destroy cleans up all pending timers and cancels future callbacks", () => {
  const { createLoadingScreenController } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  let completeCalls = 0;
  let changeAfterDestroy = 0;

  const controller = createLoadingScreenController({
    clock: sim.clock,
    onChange: () => {
      changeAfterDestroy += 1;
    },
    onComplete: () => {
      completeCalls += 1;
    },
  });

  controller.start({ kind: "session-restore" });
  controller.setAppReady(true);
  assert.ok(sim.pendingCount() > 0);

  const countBefore = changeAfterDestroy;
  controller.destroy();
  assert.equal(sim.pendingCount(), 0);

  sim.advanceBy(10000);
  assert.equal(completeCalls, 0);
  assert.equal(changeAfterDestroy, countBefore);
});

test("8. Failed authentication or critical init error aborts cleanly without faking readiness", () => {
  const { createLoadingScreenController } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  let abortedReason = null;
  let completed = false;

  const controller = createLoadingScreenController({
    clock: sim.clock,
    onAbort: (snap) => {
      abortedReason = snap.errorReason;
    },
    onComplete: () => {
      completed = true;
    },
  });

  controller.start({ kind: "session-restore" });
  sim.advanceBy(350);
  controller.fail("unauthenticated");

  const snap = controller.getSnapshot();
  assert.equal(snap.phase, "aborted");
  assert.equal(snap.isVisible, false);
  assert.equal(snap.isBlockingInteraction, false);
  assert.equal(snap.appReady, false);
  assert.equal(abortedReason, "unauthenticated");
  assert.equal(sim.pendingCount(), 0);

  sim.advanceBy(5000);
  assert.equal(completed, false);
});

test("9. Session restoration, route gating, reset-password exemption, and internal navigation suppression", () => {
  const {
    isPublicEntryRoute,
    isResetPasswordUrl,
    isAppReadyForReveal,
    shouldTriggerOnInternalNavigation,
  } = loadTsModule("src/lib/loading-screen-controller.ts");

  assert.equal(isPublicEntryRoute("/"), true);
  assert.equal(isPublicEntryRoute("/login"), true);
  assert.equal(isPublicEntryRoute("/my-desk"), false);
  assert.equal(isPublicEntryRoute("/journal"), false);

  assert.equal(isResetPasswordUrl("/login", "?mode=reset&token=abc"), true);
  assert.equal(isResetPasswordUrl("/", "?token=abc"), true);
  assert.equal(isResetPasswordUrl("/login", "?oauth=success&token=abc"), false);

  // Entering from /login must NOT mark ready while still on /login
  assert.equal(
    isAppReadyForReveal({
      authLoading: false,
      hasUser: true,
      pathname: "/login",
      startedOnPublicRoute: true,
      entryKind: "login",
      targetMounted: true,
    }),
    false
  );

  // Once navigated to /my-desk, readiness is satisfied
  assert.equal(
    isAppReadyForReveal({
      authLoading: false,
      hasUser: true,
      pathname: "/my-desk",
      startedOnPublicRoute: true,
      entryKind: "login",
      targetMounted: true,
    }),
    true
  );

  // Ordinary internal route navigation does NOT re-trigger loading screen
  assert.equal(
    shouldTriggerOnInternalNavigation({
      hasCompletedEntry: true,
      isAuthenticated: true,
      isEntryAction: false,
    }),
    false
  );

  // Initial uncompleted authenticated entry DOES trigger loading screen
  assert.equal(
    shouldTriggerOnInternalNavigation({
      hasCompletedEntry: false,
      isAuthenticated: true,
      isEntryAction: false,
    }),
    true
  );
});

test("10. Guest mode entry preserves 3s cycle, waits for welcome screen mount, and delays journal init", () => {
  const { createLoadingScreenController, isAppReadyForReveal } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  let welcomeRevealedAt = null;

  const controller = createLoadingScreenController({
    clock: sim.clock,
    onComplete: () => {
      welcomeRevealedAt = sim.now();
    },
  });

  controller.start({ kind: "guest" });
  assert.equal(
    isAppReadyForReveal({
      authLoading: false,
      hasUser: false,
      pathname: "/",
      startedOnPublicRoute: false,
      entryKind: "guest",
      targetMounted: false,
    }),
    false
  );

  assert.equal(
    isAppReadyForReveal({
      authLoading: false,
      hasUser: false,
      pathname: "/",
      startedOnPublicRoute: false,
      entryKind: "guest",
      targetMounted: true,
    }),
    true
  );

  controller.setAppReady(true);
  sim.advanceBy(3000);
  assert.equal(welcomeRevealedAt, 3000);

  // Verify BetweenLettersLanding does not bypass GuestModeWelcomeScreen or pre-initialize journal
  const landingSrc = readSrc("src/components/landing/BetweenLettersLanding.tsx");
  assert.ok(landingSrc.includes("beginGuestEntry"));
  assert.ok(landingSrc.includes("GuestModeWelcomeScreen"));
  const continueFnStart = landingSrc.indexOf("const handleContinueAsGuest");
  const continueFnEnd = landingSrc.indexOf("const handleGuestLogin");
  const continueBlock = landingSrc.slice(continueFnStart, continueFnEnd);
  assert.ok(continueBlock.includes("resetGuestDemo()"));
  assert.ok(continueBlock.includes('router.push("/journal")'));
  const resetMatches = landingSrc.match(/resetGuestDemo\(\)/g) ?? [];
  assert.equal(resetMatches.length, 1, "resetGuestDemo only runs on Continue as Guest");
});

test("11. Rapid state transitions, ready toggles, and restart after completion or abort", () => {
  const { createLoadingScreenController } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  const controller = createLoadingScreenController({ clock: sim.clock });

  controller.start({ kind: "login" });
  sim.advanceBy(100);
  controller.setAppReady(true);
  controller.setAppReady(false);
  sim.advanceBy(2000); // 2100ms reached while appReady=false -> waiting
  assert.equal(controller.getSnapshot().phase, "waiting");

  controller.fail("cancelled");
  assert.equal(controller.getSnapshot().phase, "aborted");

  // Can cleanly start a fresh cycle after abort
  assert.equal(controller.start({ kind: "login" }), true);
  assert.equal(controller.getSnapshot().sessionId, 2);
  assert.equal(controller.getSnapshot().phase, "drawing");
  controller.setAppReady(true);
  sim.advanceBy(3000);
  assert.equal(controller.getSnapshot().phase, "complete");
  assert.equal(sim.pendingCount(), 0);
});

test("12. Reduced-motion preference skips drawing, keeps 3000ms cycle, and uses restrained reveal", () => {
  const { createLoadingScreenController } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  let completedAt = null;
  const controller = createLoadingScreenController({
    clock: sim.clock,
    onComplete: () => {
      completedAt = sim.now();
    },
  });

  controller.start({ kind: "session-restore", reducedMotion: true });
  assert.equal(controller.getSnapshot().phase, "holding");
  assert.equal(controller.getSnapshot().drawCompleted, true);
  assert.equal(controller.getSnapshot().reducedMotion, true);

  sim.advanceBy(300);
  controller.setAppReady(true);
  sim.advanceBy(2199); // 2499ms
  assert.equal(controller.getSnapshot().phase, "holding");
  sim.advanceBy(1); // 2500ms
  assert.equal(controller.getSnapshot().phase, "erasing");
  sim.advanceBy(250); // 2750ms
  assert.equal(controller.getSnapshot().phase, "curtain");
  sim.advanceBy(250); // 3000ms
  assert.equal(controller.getSnapshot().phase, "complete");
  assert.equal(completedAt, 3000);

  // Also test delayed readiness under reduced motion
  const sim2 = createMockClock();
  const c2 = createLoadingScreenController({ clock: sim2.clock });
  c2.start({ kind: "login", reducedMotion: true });
  sim2.advanceBy(2500);
  assert.equal(c2.getSnapshot().phase, "waiting");
  sim2.advanceBy(1000);
  assert.equal(c2.getSnapshot().phase, "waiting");
  c2.setAppReady(true);
  assert.equal(c2.getSnapshot().phase, "erasing");
  sim2.advanceBy(500);
  assert.equal(c2.getSnapshot().phase, "complete");
});

test("13. SVG signature strokes, component, CSS, and single-overlay architecture checks", () => {
  const sig = loadTsModule("src/lib/handwritten-signature.ts");
  const validation = sig.validateSignatureStrokes();

  assert.equal(validation.valid, true, `SVG validation errors: ${validation.errors.join("; ")}`);
  assert.equal(sig.SIGNATURE_PHRASE, "Between Letters");
  assert.equal(sig.SIGNATURE_VIEWBOX, "0 0 800 176");
  assert.equal(validation.totalDrawMs, 1600);
  assert.equal(validation.totalEraseMs, 400);
  assert.equal(sig.BETWEEN_LETTERS_SIGNATURE_STROKES.length, 6);

  // Verify component uses real SVG paths (no <text> for signature) & keeps stable class across waiting
  const screenSrc = readSrc("src/components/auth/AuthSessionLoadingScreen.tsx");
  assert.ok(screenSrc.includes("export function BetweenLettersSealIcon"));
  assert.ok(screenSrc.includes("pathLength={1}"));
  assert.ok(screenSrc.includes('strokeLinecap="round"'));
  assert.ok(screenSrc.includes('strokeLinejoin="round"'));
  assert.ok(screenSrc.includes('role="status"'));
  assert.ok(screenSrc.includes('aria-busy="true"'));
  assert.ok(screenSrc.includes("bl-signature-svg--drawn"));
  assert.ok(screenSrc.includes("bl-signature-svg--erasing"));
  assert.ok(screenSrc.includes('phase === "erasing" || phase === "curtain"'));

  // Verify CSS aesthetics, curtain transform, easing, reduced-motion, and exact Dark Mode token
  const cssSrc = readSrc("src/components/auth/auth-loading.css");
  const globalsSrc = readSrc("src/app/globals.css");
  assert.ok(globalsSrc.includes("--bg-canvas: #1e1813"));
  assert.ok(cssSrc.includes("var(--bg-canvas, #1e1813)"));
  assert.equal(cssSrc.includes("#1a1613"), false);
  assert.ok(cssSrc.includes("#efe3ca"));
  assert.equal(cssSrc.includes("#ffffff"), false);
  assert.ok(cssSrc.includes("translateY(0)"));
  assert.ok(cssSrc.includes("translateY(-100%)"));
  assert.ok(cssSrc.includes("cubic-bezier(0.76, 0, 0.24, 1)"));
  assert.ok(cssSrc.includes("500ms"));
  assert.ok(cssSrc.includes("@media (prefers-reduced-motion: reduce)"));
  assert.equal(/url\(\s*["']?\/images\//i.test(cssSrc), false);

  // Verify single root loading system & non-remounting underlay
  const providerSrc = readSrc("src/components/auth/AppLoadingProvider.tsx");
  assert.ok(providerSrc.includes("bl-app-shell-underlay"));
  assert.ok(providerSrc.includes("{children}"));

  const layoutSrc = readSrc("src/app/layout.tsx");
  assert.ok(layoutSrc.includes("<AppLoadingProvider>"));

  const myDeskSrc = readSrc("src/components/MyDeskPage.tsx");
  const gateSrc = readSrc("src/components/landing/LandingEntryGate.tsx");
  const landingSrc = readSrc("src/components/landing/BetweenLettersLanding.tsx");
  assert.equal(myDeskSrc.includes("<AuthSessionLoadingScreen"), false);
  assert.equal(gateSrc.includes("<AuthSessionLoadingScreen"), false);
  assert.equal(landingSrc.includes("<AuthSessionLoadingScreen"), false);
});

test("14. Stamp timing synchronization: lands only after drawing finishes, holds during wait, and erases with signature", () => {
  const { createLoadingScreenController, getStampPhase, LOADING_TIMING } = loadTsModule(
    "src/lib/loading-screen-controller.ts"
  );
  const sim = createMockClock();
  const stampTimeline = [];

  const controller = createLoadingScreenController({
    clock: sim.clock,
    onChange: (snap) => {
      const stampPhase = getStampPhase(snap.phase);
      const prev = stampTimeline[stampTimeline.length - 1];
      if (!prev || prev.stampPhase !== stampPhase || prev.phase !== snap.phase) {
        stampTimeline.push({ at: sim.now(), phase: snap.phase, stampPhase });
      }
    },
  });

  // Initial drawing phase: stamp must stay hidden
  controller.start({ kind: "session-restore" });
  assert.equal(getStampPhase(controller.getSnapshot().phase), "hidden");

  sim.advanceBy(1599);
  assert.equal(getStampPhase(controller.getSnapshot().phase), "hidden");

  // Exactly at 1600ms (signature drawing complete), stamp lands
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "holding");
  assert.equal(getStampPhase(controller.getSnapshot().phase), "stamped");
  assert.equal(LOADING_TIMING.STAMP_IMPACT_MS >= 180 && LOADING_TIMING.STAMP_IMPACT_MS <= 250, true);

  // Delayed readiness at 2100ms enters waiting; stamp remains visible (stamped)
  sim.advanceBy(500);
  assert.equal(controller.getSnapshot().phase, "waiting");
  assert.equal(getStampPhase(controller.getSnapshot().phase), "stamped");

  // Wait another 2000ms (4100ms total): stamp never disappears early
  sim.advanceBy(2000);
  assert.equal(controller.getSnapshot().phase, "waiting");
  assert.equal(getStampPhase(controller.getSnapshot().phase), "stamped");

  // App becomes ready: signature & stamp start disappearing simultaneously
  controller.setAppReady(true);
  assert.equal(controller.getSnapshot().phase, "erasing");
  assert.equal(getStampPhase(controller.getSnapshot().phase), "erasing");

  // Curtain does not start before both finish disappearing (400ms)
  sim.advanceBy(399);
  assert.equal(controller.getSnapshot().phase, "erasing");
  sim.advanceBy(1);
  assert.equal(controller.getSnapshot().phase, "curtain");
  assert.equal(getStampPhase(controller.getSnapshot().phase), "erasing");

  // Curtain finishes at 500ms; overlay unmounts cleanly
  sim.advanceBy(500);
  assert.equal(controller.getSnapshot().phase, "complete");
  assert.equal(getStampPhase(controller.getSnapshot().phase), "hidden");
});

test("15. Vintage B.L stamp asset, left placement, worn texture filter, curtain lower edge, and dark brown token", () => {
  const stamp = loadTsModule("src/lib/vintage-stamp.ts");
  assert.equal(stamp.STAMP_INITIALS, "B.L");
  assert.equal(stamp.STAMP_INK_REFERENCE_HEX, "#8b2626");
  assert.equal(stamp.STAMP_ROTATION_DEG, -10);
  assert.equal(stamp.STAMP_INITIAL_SCALE, 1.4);
  assert.equal(stamp.STAMP_FINAL_SCALE, 1);
  assert.ok(stamp.STAMP_IMPACT_DURATION_MS >= 180 && stamp.STAMP_IMPACT_DURATION_MS <= 250);
  assert.equal(stamp.VINTAGE_STAMP_RINGS.length, 2);
  assert.ok(stamp.VINTAGE_STAMP_WEAR_SPECKS.length >= 6);

  const screenSrc = readSrc("src/components/auth/AuthSessionLoadingScreen.tsx");
  // Overlay carries data-theme="dark" so var(--bg-canvas) always resolves to Dark Mode brown
  assert.ok(screenSrc.includes('data-theme="dark"'));
  // Stamp slot sits strictly BEFORE (to the left of) the signature wordmark
  const stampSlotIdx = screenSrc.indexOf("bl-stamp-slot");
  const wordmarkIdx = screenSrc.indexOf("bl-signature-wordmark");
  assert.ok(stampSlotIdx > 0 && wordmarkIdx > stampSlotIdx);
  // Static worn-ink SVG filter & mask without an opaque background rect
  assert.ok(screenSrc.includes("<feTurbulence"));
  assert.ok(screenSrc.includes("<feDisplacementMap"));
  assert.ok(screenSrc.includes('mask="url(#bl-stamp-ink-mask)"'));
  assert.equal(screenSrc.includes("<rect"), false);
  assert.ok(screenSrc.includes("{STAMP_INITIALS}"));

  const cssSrc = readSrc("src/components/auth/auth-loading.css");
  // Stamp initial & final transform/opacity states and synchronized 400ms disappearance
  assert.ok(cssSrc.includes("scale(1.4) rotate(-10deg)"));
  assert.ok(cssSrc.includes("scale(1) rotate(-10deg)"));
  assert.ok(cssSrc.includes("animation: blStampImpact 200ms"));
  assert.ok(cssSrc.includes("animation: blStampErase 400ms"));
  assert.ok(cssSrc.includes("#8b2626"));
  assert.ok(cssSrc.includes("#9b2f2f"));
  // Waiting state breathes only the signature wordmark, keeping stamp steady
  assert.ok(cssSrc.includes(".bl-loading-overlay.is-waiting .bl-signature-wordmark"));
  assert.equal(cssSrc.includes(".bl-loading-overlay.is-waiting .bl-stamp-slot"), false);
  // Subtle lower curtain edge attached to bottom of .bl-loading-overlay and unclipped
  assert.ok(cssSrc.includes(".bl-loading-overlay::after"));
  assert.ok(cssSrc.includes("overflow: visible;"));
  assert.ok(cssSrc.includes("bottom: 0;"));
  // Reduced-motion skips stamping scale impact and fades both together
  assert.ok(cssSrc.includes('.bl-loading-overlay[data-reduced-motion="true"] .bl-stamp-slot--stamped'));
  assert.ok(cssSrc.includes('.bl-loading-overlay[data-reduced-motion="true"] .bl-stamp-slot--erasing'));

  // Landing redirect placeholder also forces data-theme="dark"
  const gateSrc = readSrc("src/components/landing/LandingEntryGate.tsx");
  assert.ok(gateSrc.includes('data-theme="dark"'));
});
