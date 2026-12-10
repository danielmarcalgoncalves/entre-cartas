/**
 * Handwritten cursive vector signature for "Between Letters".
 *
 * Pure TypeScript asset definition with zero DOM/React dependencies so both
 * the React component and automated validation suites inspect the same source.
 */

export const SIGNATURE_PHRASE = "Between Letters";
export const SIGNATURE_VIEWBOX = "0 0 800 176";
export const SIGNATURE_DRAW_DURATION_MS = 1600;
export const SIGNATURE_ERASE_DURATION_MS = 400;

export interface SignatureStroke {
  id: string;
  label: string;
  d: string;
  strokeWidth: number;
  drawDelayMs: number;
  drawDurationMs: number;
  eraseDelayMs: number;
  eraseDurationMs: number;
}

/**
 * Six coordinated fountain-pen cursive strokes forming "Between Letters"
 * on an italic calligraphic grid centered within viewBox="0 0 800 176".
 *
 * Drawing proceeds naturally left-to-right across 1600ms; withdrawal reverses
 * right-to-left across 400ms before the curtain rises.
 */
export const BETWEEN_LETTERS_SIGNATURE_STROKES: readonly SignatureStroke[] = [
  {
    id: "b-stem",
    label: "Capital B spine",
    d: "M 82 40 C 75 64 67 93 58 121 C 56 127 49 125 50 118",
    strokeWidth: 3.1,
    drawDelayMs: 0,
    drawDurationMs: 150,
    eraseDelayMs: 355,
    eraseDurationMs: 45,
  },
  {
    id: "b-bowls",
    label: "Capital B bowls and lead-in",
    d: "M 68 52 C 78 36 113 35 117 53 C 120 68 99 78 76 80 C 103 78 121 89 118 106 C 115 123 86 127 69 120 C 82 125 110 123 128 113",
    strokeWidth: 3.1,
    drawDelayMs: 140,
    drawDurationMs: 220,
    eraseDelayMs: 315,
    eraseDurationMs: 55,
  },
  {
    id: "etween",
    label: "Connected cursive etween",
    d: "M 128 113 C 141 107 159 95 161 84 C 162 77 148 77 142 87 C 135 99 136 118 151 121 C 161 122 172 114 182 98 C 190 83 196 64 200 50 C 194 74 186 101 187 117 C 188 124 204 121 218 108 C 224 98 227 89 230 82 C 224 103 226 121 238 121 C 248 121 255 102 259 83 C 254 103 257 121 269 121 C 280 121 286 102 289 84 C 295 93 305 94 324 86 C 330 78 317 77 310 88 C 303 99 306 119 321 120 C 332 121 344 111 355 95 C 363 85 362 78 350 78 C 342 79 337 94 340 112 C 343 122 359 122 374 106 C 380 95 384 85 387 81 C 383 96 380 110 378 120 C 385 95 397 80 407 81 C 414 82 405 103 403 116 C 402 122 414 121 426 110",
    strokeWidth: 3.0,
    drawDelayMs: 350,
    drawDurationMs: 480,
    eraseDelayMs: 185,
    eraseDurationMs: 140,
  },
  {
    id: "t-crossbar",
    label: "Crossbar for t in Between",
    d: "M 172 68 C 186 65 202 63 216 61",
    strokeWidth: 2.55,
    drawDelayMs: 830,
    drawDurationMs: 90,
    eraseDelayMs: 155,
    eraseDurationMs: 35,
  },
  {
    id: "letters",
    label: "Connected cursive Letters",
    d: "M 467 55 C 483 49 501 41 495 36 C 489 32 477 41 472 61 C 466 83 460 106 452 119 C 446 127 440 120 447 113 C 455 106 471 122 491 119 C 501 118 511 111 520 100 C 528 90 532 82 522 79 C 513 78 507 91 510 110 C 512 122 529 121 545 102 C 552 86 558 66 562 50 C 556 74 550 100 551 116 C 552 123 565 120 577 104 C 584 87 590 67 594 51 C 588 75 582 101 583 117 C 584 123 598 120 611 102 C 619 91 627 83 617 79 C 609 78 603 91 607 110 C 610 122 627 121 643 103 C 650 93 654 84 657 80 C 660 85 667 85 671 82 C 667 96 662 110 662 117 C 662 123 674 121 688 105 C 696 93 703 83 707 79 C 715 91 723 105 715 116 C 708 124 693 121 691 114 C 702 121 726 119 752 107",
    strokeWidth: 3.05,
    drawDelayMs: 930,
    drawDurationMs: 570,
    eraseDelayMs: 20,
    eraseDurationMs: 150,
  },
  {
    id: "tt-crossbar",
    label: "Unified crossbar for double t in Letters",
    d: "M 541 67 C 562 64 586 61 610 59",
    strokeWidth: 2.55,
    drawDelayMs: 1500,
    drawDurationMs: 100,
    eraseDelayMs: 0,
    eraseDurationMs: 30,
  },
] as const;

export interface SignatureValidationResult {
  valid: boolean;
  totalDrawMs: number;
  totalEraseMs: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  errors: string[];
}

export function validateSignatureStrokes(
  strokes: readonly SignatureStroke[] = BETWEEN_LETTERS_SIGNATURE_STROKES
): SignatureValidationResult {
  const errors: string[] = [];
  let totalDrawMs = 0;
  let totalEraseMs = 0;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  if (!Array.isArray(strokes) || strokes.length === 0) {
    errors.push("Signature must define at least one SVG stroke.");
    return {
      valid: false,
      totalDrawMs: 0,
      totalEraseMs: 0,
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      errors,
    };
  }

  for (const stroke of strokes) {
    if (!stroke.id || !stroke.d.trim().startsWith("M ")) {
      errors.push(`Stroke "${stroke.id}" must begin with a valid SVG move command.`);
    }
    if (!/\bC\b/.test(stroke.d)) {
      errors.push(`Stroke "${stroke.id}" must use smooth cubic Bezier curves.`);
    }
    if (stroke.strokeWidth <= 0) {
      errors.push(`Stroke "${stroke.id}" must have positive strokeWidth.`);
    }
    if (stroke.drawDelayMs < 0 || stroke.drawDurationMs <= 0) {
      errors.push(`Stroke "${stroke.id}" has invalid draw timing.`);
    }
    if (stroke.eraseDelayMs < 0 || stroke.eraseDurationMs <= 0) {
      errors.push(`Stroke "${stroke.id}" has invalid erase timing.`);
    }

    totalDrawMs = Math.max(totalDrawMs, stroke.drawDelayMs + stroke.drawDurationMs);
    totalEraseMs = Math.max(totalEraseMs, stroke.eraseDelayMs + stroke.eraseDurationMs);

    const nums = stroke.d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    if (nums.length < 2 || nums.length % 2 !== 0) {
      errors.push(`Stroke "${stroke.id}" has malformed coordinate pairs.`);
      continue;
    }

    for (let i = 0; i < nums.length; i += 2) {
      const x = nums[i];
      const y = nums[i + 1];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);

      if (x < 0 || x > 800 || y < 0 || y > 176) {
        errors.push(`Stroke "${stroke.id}" coordinate (${x}, ${y}) escapes viewBox 800x176.`);
      }
    }
  }

  if (totalDrawMs !== SIGNATURE_DRAW_DURATION_MS) {
    errors.push(
      `Total draw duration must equal ${SIGNATURE_DRAW_DURATION_MS}ms (got ${totalDrawMs}ms).`
    );
  }
  if (totalEraseMs !== SIGNATURE_ERASE_DURATION_MS) {
    errors.push(
      `Total erase duration must equal ${SIGNATURE_ERASE_DURATION_MS}ms (got ${totalEraseMs}ms).`
    );
  }

  return {
    valid: errors.length === 0,
    totalDrawMs,
    totalEraseMs,
    minX,
    maxX,
    minY,
    maxY,
    errors,
  };
}
