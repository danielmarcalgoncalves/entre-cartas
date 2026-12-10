"use client";

import React, { type CSSProperties } from "react";
import {
  BETWEEN_LETTERS_SIGNATURE_STROKES,
  SIGNATURE_PHRASE,
  SIGNATURE_VIEWBOX,
} from "@/lib/handwritten-signature";
import {
  getStampPhase,
  type LoadingPhase,
} from "@/lib/loading-screen-controller";
import {
  STAMP_INITIALS,
  STAMP_VIEWBOX,
  VINTAGE_STAMP_RINGS,
  VINTAGE_STAMP_WEAR_SPECKS,
} from "@/lib/vintage-stamp";
import "./auth-loading.css";

/**
 * Legacy wax/ink monogram emblem still used in Journal mode transition veil
 * and the Guest Mode Welcome dialog. Kept exported for component compatibility.
 */
export function BetweenLettersSealIcon({
  className = "bl-session-loading-icon",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle
        cx="24"
        cy="24"
        r="21.5"
        stroke="currentColor"
        strokeOpacity="0.65"
        strokeWidth="1.2"
      />
      <circle
        cx="24"
        cy="24"
        r="17.5"
        stroke="currentColor"
        strokeOpacity="0.32"
        strokeWidth="0.9"
        strokeDasharray="2 2.2"
      />
      <text
        x="24"
        y="29.5"
        textAnchor="middle"
        className="bl-seal-monogram-text"
        fontFamily="Cormorant Garamond, Georgia, serif"
        fontSize="16.5"
        fontStyle="italic"
        fontWeight="500"
        letterSpacing="0.06em"
      >
        BT
      </text>
    </svg>
  );
}

export interface AuthSessionLoadingScreenProps {
  phase?: LoadingPhase;
  reducedMotion?: boolean;
  ariaLabel?: string;
}

export function AuthSessionLoadingScreen({
  phase = "drawing",
  reducedMotion = false,
  ariaLabel = "Opening Between Letters",
}: AuthSessionLoadingScreenProps) {
  const isErasingOrLifted = phase === "erasing" || phase === "curtain";
  const isCurtainLifting = phase === "curtain";
  const isWaiting = phase === "waiting";
  const svgCycleClass = isErasingOrLifted
    ? "bl-signature-svg--erasing"
    : "bl-signature-svg--drawn";
  const stampPhase = getStampPhase(phase);

  return (
    <div
      className={`bl-loading-overlay${
        isWaiting ? " is-waiting" : ""
      }${
        isErasingOrLifted ? " is-erasing" : ""
      }${
        isCurtainLifting ? " is-curtain-lifting" : ""
      }`}
      data-theme="dark"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={ariaLabel}
      data-phase={phase}
      data-stamp-phase={stampPhase}
      data-reduced-motion={reducedMotion ? "true" : "false"}
    >
      <div className="bl-loading-texture" aria-hidden="true" />
      <div className="bl-loading-vignette" aria-hidden="true" />

      <div className="bl-signature-stage">
        <div className="bl-signature-lockup">
          {/* Vintage B.L dry-burgundy ink seal positioned to the left of the signature */}
          <div
            className={`bl-stamp-slot bl-stamp-slot--${stampPhase}`}
            data-stamp-phase={stampPhase}
            aria-hidden="true"
          >
            <svg
              className="bl-stamp-svg"
              viewBox={STAMP_VIEWBOX}
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <defs>
                {/* Static organic edge displacement & dry-ink granulation (computed once, no loop) */}
                <filter
                  id="bl-stamp-worn-ink"
                  x="-12%"
                  y="-12%"
                  width="124%"
                  height="124%"
                >
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.065"
                    numOctaves="3"
                    seed="11"
                    result="edgeNoise"
                  />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="edgeNoise"
                    scale="1.55"
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="wornEdges"
                  />
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.48"
                    numOctaves="2"
                    seed="7"
                    result="grainNoise"
                  />
                  <feColorMatrix
                    in="grainNoise"
                    type="matrix"
                    values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.35 1.55"
                    result="inkGrainAlpha"
                  />
                  <feComposite
                    in="wornEdges"
                    in2="inkGrainAlpha"
                    operator="in"
                  />
                </filter>

                {/* Uneven stamp pressure gradient and perimeter ink dropouts */}
                <radialGradient id="bl-stamp-pressure-grad" cx="46%" cy="44%" r="62%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
                  <stop offset="68%" stopColor="#ffffff" stopOpacity="0.88" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.68" />
                </radialGradient>

                <mask id="bl-stamp-ink-mask">
                  <circle cx="56" cy="56" r="56" fill="url(#bl-stamp-pressure-grad)" />
                  {VINTAGE_STAMP_WEAR_SPECKS.map((speck, idx) => (
                    <ellipse
                      key={idx}
                      cx={speck.cx}
                      cy={speck.cy}
                      rx={speck.rx}
                      ry={speck.ry}
                      transform={
                        speck.rotate
                          ? `rotate(${speck.rotate} ${speck.cx} ${speck.cy})`
                          : undefined
                      }
                      fill="#000000"
                      fillOpacity={speck.opacity}
                    />
                  ))}
                </mask>
              </defs>

              <g filter="url(#bl-stamp-worn-ink)" mask="url(#bl-stamp-ink-mask)">
                {VINTAGE_STAMP_RINGS.map((ring) => (
                  <circle
                    key={ring.id}
                    cx={ring.cx}
                    cy={ring.cy}
                    r={ring.r}
                    className="bl-stamp-ring"
                    strokeWidth={ring.strokeWidth}
                    strokeDasharray={ring.strokeDasharray}
                    strokeDashoffset={ring.strokeDashoffset}
                    strokeLinecap="round"
                    strokeOpacity={ring.opacity}
                  />
                ))}
                <text
                  x="56"
                  y="65.5"
                  textAnchor="middle"
                  className="bl-stamp-initials"
                >
                  {STAMP_INITIALS}
                </text>
              </g>
            </svg>
          </div>

          <div className="bl-signature-wordmark">
            <svg
              className={`bl-signature-svg ${svgCycleClass}`}
              viewBox={SIGNATURE_VIEWBOX}
              fill="none"
              preserveAspectRatio="xMidYMid meet"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              {BETWEEN_LETTERS_SIGNATURE_STROKES.map((stroke) => {
                const strokeStyle = {
                  "--draw-delay": `${stroke.drawDelayMs}ms`,
                  "--draw-duration": `${stroke.drawDurationMs}ms`,
                  "--erase-delay": `${stroke.eraseDelayMs}ms`,
                  "--erase-duration": `${stroke.eraseDurationMs}ms`,
                } as CSSProperties;

                return (
                  <path
                    key={stroke.id}
                    data-stroke-id={stroke.id}
                    className="bl-signature-path"
                    d={stroke.d}
                    pathLength={1}
                    strokeWidth={stroke.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={strokeStyle}
                  />
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      <span className="bl-sr-only">
        {SIGNATURE_PHRASE} — {ariaLabel}
      </span>
    </div>
  );
}

export default AuthSessionLoadingScreen;
