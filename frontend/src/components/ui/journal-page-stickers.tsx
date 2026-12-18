"use client";

import * as React from "react";

export type StickerMotifId =
  | "stamp-airmail-rose"
  | "stamp-botanical-olive"
  | "stamp-midnight-moon"
  | "flower-chamomile"
  | "flower-lavender"
  | "botanical-olive"
  | "botanical-fern"
  | "celestial-crescent"
  | "celestial-stars"
  | "brass-sunburst"
  | "postmark-circle"
  | "specimen-label"
  | "library-slip";

export interface JournalStickerSvgProps {
  motif: StickerMotifId;
  className?: string;
}

/**
 * Crisp, transparent vector stickers & postal ephemera for landing sample spreads.
 * Each SVG maintains its natural aspect ratio without opaque box backgrounds.
 */
export function JournalStickerSvg({ motif, className }: JournalStickerSvgProps) {
  switch (motif) {
    case "stamp-airmail-rose":
      return (
        <svg viewBox="0 0 100 118" fill="none" className={className} aria-hidden="true">
          <path
            d="M8 6 H92 V112 H8 Z"
            fill="#FAF3E5"
            stroke="#C7B496"
            strokeWidth="1.6"
            strokeDasharray="3 3"
          />
          <rect x="14" y="12" width="72" height="94" fill="#F4E7D4" stroke="#8B2D2B" strokeWidth="1.3" />
          <rect x="18" y="16" width="64" height="86" stroke="#8B2D2B" strokeWidth="0.6" strokeDasharray="2 2" />
          <text x="50" y="29" textAnchor="middle" fill="#8B2D2B" fontSize="8" fontFamily="serif" letterSpacing="1.5">
            AIR MAIL
          </text>
          <path
            d="M50 42 C42 42 36 49 36 56 C36 67 50 76 50 76 C50 76 64 67 64 56 C64 49 58 42 50 42 Z"
            fill="#9E312E"
            opacity="0.88"
          />
          <path d="M34 86 H66" stroke="#8B2D2B" strokeWidth="0.9" />
          <text x="50" y="96" textAnchor="middle" fill="#6B201E" fontSize="7.2" fontFamily="serif" letterSpacing="1">
            POST 1924
          </text>
        </svg>
      );

    case "stamp-botanical-olive":
      return (
        <svg viewBox="0 0 100 118" fill="none" className={className} aria-hidden="true">
          <rect
            x="8"
            y="6"
            width="84"
            height="106"
            fill="#F7F3E9"
            stroke="#B4AB94"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <rect x="14" y="12" width="72" height="94" fill="#EBF0E3" stroke="#2D4A36" strokeWidth="1.3" />
          <text x="50" y="27" textAnchor="middle" fill="#2D4A36" fontSize="7.5" fontFamily="serif" letterSpacing="1.4">
            BOTANICA
          </text>
          <path d="M50 82 C50 64 49 48 54 35" stroke="#2D4A36" strokeWidth="1.6" strokeLinecap="round" />
          <ellipse cx="42" cy="52" rx="8" ry="3.4" transform="rotate(-28 42 52)" fill="#4D6F56" />
          <ellipse cx="59" cy="46" rx="8" ry="3.4" transform="rotate(24 59 46)" fill="#4D6F56" />
          <ellipse cx="42" cy="67" rx="8" ry="3.4" transform="rotate(-22 42 67)" fill="#4D6F56" />
          <ellipse cx="59" cy="62" rx="8" ry="3.4" transform="rotate(26 59 62)" fill="#4D6F56" />
          <text x="50" y="97" textAnchor="middle" fill="#2D4A36" fontSize="7.2" fontFamily="serif" letterSpacing="1">
            05 CENTS
          </text>
        </svg>
      );

    case "stamp-midnight-moon":
      return (
        <svg viewBox="0 0 100 118" fill="none" className={className} aria-hidden="true">
          <rect
            x="8"
            y="6"
            width="84"
            height="106"
            fill="#F5F0E4"
            stroke="#A69B84"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <rect x="14" y="12" width="72" height="94" fill="#222C3A" stroke="#C5A568" strokeWidth="1.3" />
          <text x="50" y="27" textAnchor="middle" fill="#E6D2A2" fontSize="7.4" fontFamily="serif" letterSpacing="1.4">
            NOCTURNE
          </text>
          <path d="M55 41 A17 17 0 1 0 65 70 A13 13 0 1 1 55 41 Z" fill="#E6D2A2" />
          <circle cx="62" cy="46" r="1.8" fill="#E6D2A2" />
          <circle cx="34" cy="43" r="1.4" fill="#E6D2A2" />
          <circle cx="38" cy="74" r="1.2" fill="#E6D2A2" />
          <text x="50" y="97" textAnchor="middle" fill="#E6D2A2" fontSize="6.9" fontFamily="serif" letterSpacing="1.2">
            NIGHT POST
          </text>
        </svg>
      );

    case "flower-chamomile":
      return (
        <svg viewBox="0 0 100 130" fill="none" className={className} aria-hidden="true">
          <path d="M50 120 Q48 85 50 48" stroke="#5B6B46" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M50 94 Q34 86 28 74" stroke="#5B6B46" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M50 82 Q64 74 70 64" stroke="#5B6B46" strokeWidth="1.7" strokeLinecap="round" />
          <g transform="translate(50, 42)">
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
              <ellipse
                key={deg}
                cx="0"
                cy="-16"
                rx="4.2"
                ry="11"
                transform={`rotate(${deg})`}
                fill="#FDF9EE"
                stroke="#C9B99A"
                strokeWidth="0.9"
              />
            ))}
            <circle cx="0" cy="0" r="8.5" fill="#D59A3A" stroke="#9D6B1D" strokeWidth="1" />
          </g>
        </svg>
      );

    case "flower-lavender":
      return (
        <svg viewBox="0 0 90 140" fill="none" className={className} aria-hidden="true">
          <path d="M46 130 Q45 86 46 28" stroke="#5A6B4A" strokeWidth="2" strokeLinecap="round" />
          <path d="M46 105 Q34 98 28 90" stroke="#5A6B4A" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M46 95 Q57 88 63 80" stroke="#5A6B4A" strokeWidth="1.5" strokeLinecap="round" />
          {[32, 42, 52, 62, 72].map((y, idx) => (
            <g key={y}>
              <ellipse
                cx={idx % 2 === 0 ? 40 : 52}
                cy={y}
                rx="4.8"
                ry="7.5"
                transform={`rotate(${idx % 2 === 0 ? -18 : 18} ${idx % 2 === 0 ? 40 : 52} ${y})`}
                fill="#8C7AA8"
                stroke="#5F4E78"
                strokeWidth="0.9"
              />
              <ellipse
                cx={idx % 2 === 0 ? 52 : 40}
                cy={y + 4}
                rx="4.4"
                ry="7"
                transform={`rotate(${idx % 2 === 0 ? 20 : -20} ${idx % 2 === 0 ? 52 : 40} ${y + 4})`}
                fill="#9E8CB8"
                stroke="#5F4E78"
                strokeWidth="0.9"
              />
            </g>
          ))}
          <ellipse cx="46" cy="24" rx="4.2" ry="7" fill="#7D6B99" stroke="#5F4E78" strokeWidth="0.9" />
        </svg>
      );

    case "botanical-olive":
      return (
        <svg viewBox="0 0 110 96" fill="none" className={className} aria-hidden="true">
          <path d="M16 74 Q54 50 94 24" stroke="#5B6947" strokeWidth="2.1" strokeLinecap="round" />
          <ellipse cx="32" cy="54" rx="11" ry="4.5" transform="rotate(-48 32 54)" fill="#70805B" stroke="#4D5B3B" strokeWidth="0.9" />
          <ellipse cx="48" cy="62" rx="11" ry="4.5" transform="rotate(14 48 62)" fill="#7E8F67" stroke="#4D5B3B" strokeWidth="0.9" />
          <ellipse cx="56" cy="39" rx="11" ry="4.5" transform="rotate(-44 56 39)" fill="#70805B" stroke="#4D5B3B" strokeWidth="0.9" />
          <ellipse cx="72" cy="46" rx="11" ry="4.5" transform="rotate(12 72 46)" fill="#7E8F67" stroke="#4D5B3B" strokeWidth="0.9" />
          <ellipse cx="82" cy="26" rx="10" ry="4" transform="rotate(-38 82 26)" fill="#70805B" stroke="#4D5B3B" strokeWidth="0.9" />
          <circle cx="44" cy="48" r="4.2" fill="#3B452F" />
          <circle cx="67" cy="35" r="4.2" fill="#3B452F" />
        </svg>
      );

    case "botanical-fern":
      return (
        <svg viewBox="0 0 92 132" fill="none" className={className} aria-hidden="true">
          <path d="M46 122 Q44 74 48 16" stroke="#4D6642" strokeWidth="2.1" strokeLinecap="round" />
          {[32, 46, 60, 74, 88, 102].map((y, idx) => {
            const span = 12 + idx * 3;
            return (
              <g key={y}>
                <path
                  d={`M46 ${y} Q${46 - span} ${y - 6} ${46 - span - 5} ${y - 2} Q${46 - span} ${y + 3} 46 ${y + 2}`}
                  fill="#668259"
                  stroke="#3E5434"
                  strokeWidth="0.8"
                />
                <path
                  d={`M46 ${y - 3} Q${46 + span} ${y - 9} ${46 + span + 5} ${y - 5} Q${46 + span} ${y} 46 ${y - 1}`}
                  fill="#759267"
                  stroke="#3E5434"
                  strokeWidth="0.8"
                />
              </g>
            );
          })}
        </svg>
      );

    case "celestial-crescent":
      return (
        <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
          <path
            d="M58 18 A28 28 0 1 0 82 68 A22 22 0 1 1 58 18 Z"
            fill="#C99F52"
            stroke="#876326"
            strokeWidth="1.4"
          />
          <path d="M68 24 L70 30 L76 32 L70 34 L68 40 L66 34 L60 32 L66 30 Z" fill="#C99F52" />
          <circle cx="77" cy="48" r="2.2" fill="#B5893B" />
          <circle cx="52" cy="34" r="1.7" fill="#B5893B" />
        </svg>
      );

    case "celestial-stars":
      return (
        <svg viewBox="0 0 110 72" fill="none" className={className} aria-hidden="true">
          <path d="M26 18 L29 27 L38 30 L29 33 L26 42 L23 33 L14 30 L23 27 Z" fill="#B98A3E" opacity="0.88" />
          <path d="M62 10 L64 16 L70 18 L64 20 L62 26 L60 20 L54 18 L60 16 Z" fill="#8C6226" opacity="0.82" />
          <path d="M84 36 L86.5 43 L94 45.5 L86.5 48 L84 55 L81.5 48 L74 45.5 L81.5 43 Z" fill="#B98A3E" opacity="0.85" />
          <circle cx="46" cy="44" r="2" fill="#8C6226" opacity="0.7" />
          <circle cx="96" cy="20" r="1.5" fill="#8C6226" opacity="0.65" />
        </svg>
      );

    case "brass-sunburst":
      return (
        <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
          {Array.from({ length: 12 }).map((_, idx) => {
            const deg = idx * 30;
            return (
              <line
                key={deg}
                x1="50"
                y1="12"
                x2="50"
                y2={idx % 2 === 0 ? "26" : "30"}
                stroke="#B38336"
                strokeWidth={idx % 2 === 0 ? "2" : "1.3"}
                strokeLinecap="round"
                transform={`rotate(${deg} 50 50)`}
              />
            );
          })}
          <circle cx="50" cy="50" r="14" fill="#E3C37A" stroke="#9B6E24" strokeWidth="1.5" />
          <circle cx="50" cy="50" r="7" fill="none" stroke="#9B6E24" strokeWidth="0.9" strokeDasharray="2 2" />
        </svg>
      );

    case "postmark-circle":
      return (
        <svg viewBox="0 0 120 90" fill="none" className={className} aria-hidden="true">
          <g opacity="0.78" stroke="#5A4535">
            <circle cx="44" cy="45" r="30" strokeWidth="1.6" />
            <circle cx="44" cy="45" r="22" strokeWidth="0.9" strokeDasharray="2.5 2" />
            <text x="44" y="34" textAnchor="middle" fill="#5A4535" stroke="none" fontSize="6.5" fontFamily="serif" letterSpacing="1.2">
              BETWEEN LETTERS
            </text>
            <text x="44" y="48" textAnchor="middle" fill="#5A4535" stroke="none" fontSize="7.2" fontFamily="monospace" fontWeight="700">
              14 OCT
            </text>
            <text x="44" y="61" textAnchor="middle" fill="#5A4535" stroke="none" fontSize="6" fontFamily="serif" letterSpacing="1">
              AIR POST
            </text>
            <path d="M68 33 Q88 28 110 35" strokeWidth="1.3" fill="none" />
            <path d="M72 44 Q92 39 112 46" strokeWidth="1.3" fill="none" />
            <path d="M68 55 Q88 50 110 57" strokeWidth="1.3" fill="none" />
          </g>
        </svg>
      );

    case "specimen-label":
      return (
        <svg viewBox="0 0 140 72" fill="none" className={className} aria-hidden="true">
          <rect x="4" y="6" width="132" height="60" rx="2" fill="#F8F1E1" stroke="#8C6D46" strokeWidth="1.5" />
          <rect x="9" y="11" width="122" height="50" rx="1" stroke="#8C6D46" strokeWidth="0.7" strokeDasharray="3 2" />
          <text x="70" y="29" textAnchor="middle" fill="#4B3826" fontSize="9" fontFamily="serif" letterSpacing="1.8">
            KEPT ARCHIVE
          </text>
          <line x1="24" y1="37" x2="116" y2="37" stroke="#A68B66" strokeWidth="0.8" />
          <text x="70" y="51" textAnchor="middle" fill="#6E543B" fontSize="8" fontFamily="monospace" letterSpacing="1.2">
            FOLIO NO. 042
          </text>
        </svg>
      );

    case "library-slip":
      return (
        <svg viewBox="0 0 144 76" fill="none" className={className} aria-hidden="true">
          <rect x="3" y="4" width="138" height="68" rx="3" fill="#FBF5E8" stroke="#B69F7D" strokeWidth="1.3" />
          <line x1="14" y1="22" x2="130" y2="22" stroke="#AD5B30" strokeWidth="1.1" strokeOpacity="0.65" />
          <line x1="14" y1="38" x2="130" y2="38" stroke="#9F8B6E" strokeWidth="0.7" strokeOpacity="0.55" />
          <line x1="14" y1="54" x2="130" y2="54" stroke="#9F8B6E" strokeWidth="0.7" strokeOpacity="0.55" />
          <text x="16" y="17" fill="#7D3B26" fontSize="7.4" fontFamily="monospace" letterSpacing="1.3">
            DATE DUE · FIELD NOTES
          </text>
          <text x="16" y="34" fill="#4A3A2B" fontSize="8" fontFamily="serif" fontStyle="italic">
            Kept between pressed pages
          </text>
        </svg>
      );
  }
}
