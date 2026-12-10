"use client";

import React from "react";
import { getPromptCategoryVisual } from "@/lib/prompt-category-visuals";

export interface PromptCategoryEmblemProps {
  slug?: string | null;
  size?: number;
  className?: string;
}

/**
 * Lightweight inline SVG emblem communicating each prompt category's emotional motif
 * (and classic neutral star for custom prompts without a category).
 */
export function PromptCategoryEmblem({
  slug,
  size = 52,
  className,
}: PromptCategoryEmblemProps) {
  const { slug: resolvedSlug } = getPromptCategoryVisual(slug);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {resolvedSlug === "daily-check-in" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="26" strokeWidth="1.2" opacity="0.55" />
          <path d="M14 42H50" strokeWidth="1.5" opacity="0.85" />
          <path
            d="M32 42V18"
            strokeWidth="1.6"
          />
          <path
            d="M32 34C24 33 20 27 21 22C26 22 31 27 32 34Z"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.5"
          />
          <path
            d="M32 28C40 27 44 21 43 16C38 16 33 21 32 28Z"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.5"
          />
          <path
            d="M23 42C23 37.5 27 34 32 34C37 34 41 37.5 41 42"
            strokeWidth="1.4"
            opacity="0.7"
          />
        </g>
      )}

      {resolvedSlug === "deep-self-discovery" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="32"
            cy="32"
            r="26"
            strokeWidth="1.1"
            strokeDasharray="3 4"
            opacity="0.65"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="14"
            ry="20"
            fill="currentColor"
            fillOpacity="0.12"
            strokeWidth="1.6"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="9.5"
            ry="15"
            strokeWidth="1.1"
            opacity="0.7"
          />
          <path d="M26 24L34 16" strokeWidth="1.2" opacity="0.6" />
          <circle cx="32" cy="32" r="2.2" fill="currentColor" />
          <circle cx="48" cy="18" r="1.6" fill="currentColor" opacity="0.85" />
          <circle cx="16" cy="46" r="1.6" fill="currentColor" opacity="0.85" />
        </g>
      )}

      {resolvedSlug === "gratitude-small-joys" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="25" strokeWidth="1.1" opacity="0.4" />
          <path
            d="M32 13C34.8 13 36.2 21 32 27C27.8 21 29.2 13 32 13Z"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.4"
          />
          <path
            d="M32 51C34.8 51 36.2 43 32 37C27.8 43 29.2 51 32 51Z"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.4"
          />
          <path
            d="M13 32C13 29.2 21 27.8 27 32C21 36.2 13 34.8 13 32Z"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.4"
          />
          <path
            d="M51 32C51 29.2 43 27.8 37 32C43 36.2 51 34.8 51 32Z"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.4"
          />
          <path
            d="M18.6 18.6C20.6 16.6 26.8 21.4 28.5 28.5C21.4 26.8 16.6 20.6 18.6 18.6Z"
            fill="currentColor"
            fillOpacity="0.14"
            strokeWidth="1.4"
          />
          <path
            d="M45.4 45.4C43.4 47.4 37.2 42.6 35.5 35.5C42.6 37.2 47.4 43.4 45.4 45.4Z"
            fill="currentColor"
            fillOpacity="0.14"
            strokeWidth="1.4"
          />
          <path
            d="M45.4 18.6C47.4 20.6 42.6 26.8 35.5 28.5C37.2 21.4 43.4 16.6 45.4 18.6Z"
            fill="currentColor"
            fillOpacity="0.14"
            strokeWidth="1.4"
          />
          <path
            d="M18.6 45.4C16.6 43.4 21.4 37.2 28.5 35.5C26.8 42.6 20.6 47.4 18.6 45.4Z"
            fill="currentColor"
            fillOpacity="0.14"
            strokeWidth="1.4"
          />
          <circle
            cx="32"
            cy="32"
            r="5.5"
            fill="currentColor"
            fillOpacity="0.28"
            strokeWidth="1.6"
          />
        </g>
      )}

      {resolvedSlug === "goals-next-chapters" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="25" strokeWidth="1.3" opacity="0.82" />
          <circle
            cx="32"
            cy="32"
            r="19"
            strokeWidth="1"
            strokeDasharray="2.5 3.5"
            opacity="0.6"
          />
          <path
            d="M32 11L36.5 27.5L53 32L36.5 36.5L32 53L27.5 36.5L11 32L27.5 27.5Z"
            fill="currentColor"
            fillOpacity="0.2"
            strokeWidth="1.5"
          />
          <path d="M22 22L28.5 28.5M42 22L35.5 28.5M22 42L28.5 35.5M42 42L35.5 35.5" strokeWidth="1.2" opacity="0.7" />
          <circle cx="32" cy="32" r="3" fill="currentColor" />
        </g>
      )}

      {resolvedSlug === "relationships-connection" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M32 12C35.2 12 37.2 14.2 39.8 14.8C42.5 15.5 45.2 14.4 47.2 16.5C49.3 18.5 48.2 21.3 48.9 24C49.6 26.6 52 28.8 52 32C52 35.2 49.6 37.4 48.9 40C48.2 42.7 49.3 45.5 47.2 47.5C45.2 49.6 42.5 48.5 39.8 49.2C37.2 49.8 35.2 52 32 52C28.8 52 26.8 49.8 24.2 49.2C21.5 48.5 18.8 49.6 16.8 47.5C14.7 45.5 15.8 42.7 15.1 40C14.4 37.4 12 35.2 12 32C12 28.8 14.4 26.6 15.1 24C15.8 21.3 14.7 18.5 16.8 16.5C18.8 14.4 21.5 15.5 24.2 14.8C26.8 14.2 28.8 12 32 12Z"
            fill="currentColor"
            fillOpacity="0.16"
            strokeWidth="1.5"
          />
          <circle cx="32" cy="32" r="12.5" strokeWidth="1.2" opacity="0.85" />
          <path
            d="M25 32C25 28 28.5 25.5 32 29.5C35.5 25.5 39 28 39 32C39 36.2 32 40 32 40C32 40 25 36.2 25 32Z"
            fill="currentColor"
            fillOpacity="0.22"
            strokeWidth="1.3"
          />
        </g>
      )}

      {resolvedSlug === "work-craft" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 50V14H50" strokeWidth="1.4" opacity="0.65" />
          <path d="M14 24H19M14 34H18M14 44H19M24 14V19M34 14V18M44 14V19" strokeWidth="1.2" opacity="0.6" />
          <path
            d="M38 17L47 26L33 44L21 47L24 35L38 17Z"
            fill="currentColor"
            fillOpacity="0.18"
            strokeWidth="1.6"
          />
          <path d="M21 47L32 36" strokeWidth="1.3" />
          <circle cx="34" cy="34" r="2.2" fill="currentColor" />
        </g>
      )}

      {resolvedSlug === "shadow-work-hard-truths" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="25" strokeWidth="1.1" opacity="0.55" />
          <path
            d="M38 16C28.5 17.4 21 25.6 21 35.5C21 45.4 28.5 52.6 38 54C30.8 55.6 22.4 53 17.5 46.8C12.6 40.6 12.6 29.4 17.5 23.2C22.4 17 30.8 14.4 38 16Z"
            fill="currentColor"
            fillOpacity="0.22"
            strokeWidth="1.6"
          />
          <path
            d="M41 25C45 29.5 47 33.8 47 37.5C47 41.2 44.3 44 41 44C37.7 44 35 41.2 35 37.5C35 33.8 37 29.5 41 25Z"
            fill="currentColor"
            fillOpacity="0.2"
            strokeWidth="1.4"
          />
          <path d="M41 33V39" strokeWidth="1.2" />
        </g>
      )}

      {resolvedSlug === "memories-nostalgia" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="14"
            y="11"
            width="36"
            height="42"
            rx="3"
            fill="currentColor"
            fillOpacity="0.12"
            strokeWidth="1.6"
          />
          <rect
            x="19"
            y="16"
            width="26"
            height="24"
            rx="1.5"
            fill="currentColor"
            fillOpacity="0.14"
            strokeWidth="1.3"
          />
          <path d="M12 18V11H19M52 18V11H45" strokeWidth="1.4" opacity="0.75" />
          <path d="M21 36L28 28L34 33L39 27L43 36" strokeWidth="1.3" />
          <circle cx="26" cy="22" r="2" fill="currentColor" opacity="0.8" />
          <path d="M24 46.5H40" strokeWidth="1.3" opacity="0.7" />
        </g>
      )}

      {resolvedSlug === "curiosity-big-ideas" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="24" strokeWidth="1.3" opacity="0.75" />
          <ellipse
            cx="32"
            cy="32"
            rx="24"
            ry="10"
            transform="rotate(-28 32 32)"
            strokeWidth="1.4"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="24"
            ry="10"
            transform="rotate(28 32 32)"
            strokeWidth="1.4"
            opacity="0.82"
          />
          <circle
            cx="32"
            cy="32"
            r="5"
            fill="currentColor"
            fillOpacity="0.24"
            strokeWidth="1.5"
          />
          <circle cx="49" cy="21" r="2.2" fill="currentColor" />
          <circle cx="15" cy="43" r="1.8" fill="currentColor" opacity="0.8" />
        </g>
      )}

      {resolvedSlug === "lighthearted-fun" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M32 13L35.5 23.5L46 21L39 29.5L47 37L36.2 36.5L32 47L27.8 36.5L17 37L25 29.5L18 21L28.5 23.5Z"
            fill="currentColor"
            fillOpacity="0.22"
            strokeWidth="1.6"
          />
          <path
            d="M14 16C16 14 19 14 20 16M46 47C48 45 51 45 52 47"
            strokeWidth="1.4"
            opacity="0.75"
          />
          <circle cx="49" cy="16" r="2" fill="currentColor" />
          <circle cx="15" cy="46" r="2" fill="currentColor" />
          <circle cx="32" cy="30" r="2.4" fill="currentColor" />
        </g>
      )}

      {resolvedSlug === "neutral" && (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="32"
            cy="32"
            r="28"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.65"
          />
          <circle cx="32" cy="32" r="21" strokeWidth="1.2" opacity="0.88" />
          <path
            d="M32 16L35.2 28.8L48 32L35.2 35.2L32 48L28.8 35.2L16 32L28.8 28.8Z"
            fill="currentColor"
            fillOpacity="0.2"
            strokeWidth="1.3"
          />
          <circle cx="32" cy="32" r="2.8" fill="currentColor" />
        </g>
      )}
    </svg>
  );
}

export default PromptCategoryEmblem;
