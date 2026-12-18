"use client";

import * as React from "react";
import { JournalStickerSvg, type StickerMotifId } from "./journal-page-stickers";

export type JournalCoverTrim = "brown" | "green" | "wine";
export type JournalPaperTone = "ivory" | "cream" | "linen" | "parchment";

export interface JournalPagePhoto {
  id: string;
  src: string;
  alt: string;
  /** Percentage coordinates relative to THIS individual A5 page (0-100). */
  x: number;
  y: number;
  w: number;
  aspectRatio?: string;
  variant?: "polaroid" | "tape" | "clean";
  caption?: string;
  rotate?: number;
  tapeTone?: "kraft" | "sage" | "linen" | "burgundy";
  zIndex?: number;
}

export interface JournalPageText {
  id: string;
  /** Percentage coordinates relative to THIS individual A5 page (0-100). */
  x: number;
  y: number;
  w: number;
  title?: string;
  body?: string;
  variant?: "handwritten" | "card" | "typewriter" | "caption";
  rotate?: number;
  inkColor?: string;
  align?: "left" | "center" | "right";
  scale?: number;
  zIndex?: number;
}

export interface JournalPageSticker {
  id: string;
  kind: "image" | "svg";
  src?: string;
  motif?: StickerMotifId;
  alt: string;
  /** Percentage coordinates relative to THIS individual A5 page (0-100). */
  x: number;
  y: number;
  w: number;
  aspectRatio?: string;
  rotate?: number;
  opacity?: number;
  zIndex?: number;
}

export interface JournalPageTape {
  id: string;
  x: number;
  y: number;
  w: number;
  h?: number;
  rotate?: number;
  tone?: "kraft" | "sage" | "linen" | "burgundy";
  zIndex?: number;
}

export interface JournalPageData {
  paperTone?: JournalPaperTone;
  ruled?: boolean;
  marginDate?: string;
  pageNumber?: string;
  photos?: readonly JournalPagePhoto[];
  texts?: readonly JournalPageText[];
  stickers?: readonly JournalPageSticker[];
  tapes?: readonly JournalPageTape[];
}

export interface PhysicalJournalPageProps {
  side: "l" | "r";
  page?: JournalPageData;
  coverColor?: JournalCoverTrim;
  defaultPaperTone?: JournalPaperTone;
  eagerImages?: boolean;
}

// 16 evenly spaced writing rules inside an A5 sheet (148mm x 210mm)
const RULE_Y_POSITIONS = Array.from({ length: 16 }, (_, idx) => 28 + idx * 10.5);

const PAPER_PALETTE: Record<JournalPaperTone, { base: string; highlight: string; edge: string }> = {
  ivory: { base: "#f6efe2", highlight: "#fbf7ef", edge: "#e6dbc6" },
  cream: { base: "#f3e9d6", highlight: "#f8f1e3", edge: "#e2d4bc" },
  linen: { base: "#efe8db", highlight: "#f5efe5", edge: "#dfd4c1" },
  parchment: { base: "#ede1cb", highlight: "#f3e9d6", edge: "#dac9ab" },
};

const COVER_PALETTE: Record<JournalCoverTrim, { leather: string; seam: string }> = {
  brown: { leather: "#42220b", seam: "rgba(214, 180, 114, 0.44)" },
  green: { leather: "#163321", seam: "rgba(182, 198, 146, 0.42)" },
  wine: { leather: "#3a0f18", seam: "rgba(216, 166, 116, 0.44)" },
};

const TAPE_PALETTE: Record<NonNullable<JournalPageTape["tone"]>, string> = {
  kraft: "rgba(214, 189, 144, 0.78)",
  sage: "rgba(171, 186, 152, 0.76)",
  linen: "rgba(234, 224, 198, 0.80)",
  burgundy: "rgba(162, 92, 94, 0.68)",
};

/**
 * Renders one independent physical A5 portrait notebook page (148mm x 210mm).
 * All elements use local percentage coordinates bound strictly to this page so
 * rotations, folding, and perspective scaling never detach or mirror content.
 */
export function PhysicalJournalPage({
  side,
  page,
  coverColor = "brown",
  defaultPaperTone = "ivory",
  eagerImages = false,
}: PhysicalJournalPageProps) {
  const tone = page?.paperTone ?? defaultPaperTone;
  const paper = PAPER_PALETTE[tone];
  const cover = COVER_PALETTE[coverColor];
  const isRuled = page?.ruled !== false;
  const isLeft = side === "l";

  const backgroundStyle = isLeft
    ? `linear-gradient(90deg, ${paper.edge} 0%, ${paper.highlight} 12%, ${paper.base} 84%, ${paper.edge} 100%)`
    : `linear-gradient(270deg, ${paper.edge} 0%, ${paper.highlight} 12%, ${paper.base} 84%, ${paper.edge} 100%)`;

  const xStart = isLeft ? 10 : 14;
  const xEnd = isLeft ? 134 : 138;

  return (
    <div
      className="jsc-phys-page"
      data-side={side}
      data-paper-tone={tone}
      style={{
        background: backgroundStyle,
        ["--jsc-cover-color" as string]: cover.leather,
        ["--jsc-cover-seam" as string]: cover.seam,
      }}
    >
      {/* Subtle hardbound leather cover rim & stacked paper thickness edge */}
      <div className="jsc-cover-rim" aria-hidden="true" />
      <div className="jsc-paper-stack" aria-hidden="true" />

      {/* Restrained tactile paper grain overlay */}
      <div className="jsc-paper-grain" aria-hidden="true" />

      {/* Proportionally scaling A5 ruled lines SVG (148 x 210 mm coordinate system) */}
      {isRuled && (
        <svg
          className="jsc-ruled-svg"
          viewBox="0 0 148 210"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1={xStart}
            y1="20"
            x2={xEnd}
            y2="20"
            stroke="#8c785c"
            strokeOpacity="0.30"
            strokeWidth="0.38"
          />
          {RULE_Y_POSITIONS.map((y) => (
            <line
              key={y}
              x1={xStart}
              y1={y}
              x2={xEnd}
              y2={y}
              stroke="#8c785c"
              strokeOpacity="0.24"
              strokeWidth="0.32"
            />
          ))}
        </svg>
      )}

      {/* Optional subtle date & archival folio number on the outer corner */}
      {page?.marginDate ? (
        <span className="jsc-margin-date" data-side={side}>
          {page.marginDate}
        </span>
      ) : null}

      {page?.pageNumber ? (
        <span className="jsc-page-num" data-side={side}>
          {page.pageNumber}
        </span>
      ) : null}

      {/* Independent Washi Tapes */}
      {page?.tapes?.map((tape) => (
        <div
          key={tape.id}
          className="jsc-washi-strip"
          aria-hidden="true"
          style={{
            left: `${tape.x}%`,
            top: `${tape.y}%`,
            width: `${tape.w}%`,
            height: `${tape.h ?? 3.6}%`,
            background: TAPE_PALETTE[tape.tone ?? "kraft"],
            transform: `rotate(${tape.rotate ?? 0}deg)`,
            zIndex: tape.zIndex ?? 4,
          }}
        />
      ))}

      {/* Independent Photographs */}
      {page?.photos?.map((photo) => {
        const variant = photo.variant ?? "polaroid";
        const aspect = photo.aspectRatio ?? "4 / 5";
        return (
          <figure
            key={photo.id}
            className="jsc-page-photo"
            data-variant={variant}
            style={{
              left: `${photo.x}%`,
              top: `${photo.y}%`,
              width: `${photo.w}%`,
              transform: `rotate(${photo.rotate ?? 0}deg)`,
              zIndex: photo.zIndex ?? 3,
              ["--jsc-tape-bg" as string]: TAPE_PALETTE[photo.tapeTone ?? "kraft"],
            }}
          >
            {variant === "tape" && <span className="jsc-photo-tape" aria-hidden="true" />}
            <img
              src={photo.src}
              alt={photo.alt}
              draggable={false}
              loading={eagerImages ? "eager" : "lazy"}
              decoding="async"
              style={{ aspectRatio: aspect }}
            />
            {photo.caption ? <figcaption>{photo.caption}</figcaption> : null}
          </figure>
        );
      })}

      {/* Independent Text Blocks */}
      {page?.texts?.map((txt) => {
        const variant = txt.variant ?? "handwritten";
        return (
          <div
            key={txt.id}
            className="jsc-page-text"
            data-variant={variant}
            style={{
              left: `${txt.x}%`,
              top: `${txt.y}%`,
              width: `${txt.w}%`,
              transform: `rotate(${txt.rotate ?? 0}deg)`,
              color: txt.inkColor,
              textAlign: txt.align ?? "left",
              zIndex: txt.zIndex ?? 5,
              ["--jsc-text-scale" as string]: String(txt.scale ?? 1),
            }}
          >
            {txt.title ? <strong className="jsc-page-text-title">{txt.title}</strong> : null}
            {txt.body ? <p className="jsc-page-text-body">{txt.body}</p> : null}
          </div>
        );
      })}

      {/* Independent Transparent Stickers & Stamps */}
      {page?.stickers?.map((sticker) => (
        <div
          key={sticker.id}
          className="jsc-page-sticker"
          style={{
            left: `${sticker.x}%`,
            top: `${sticker.y}%`,
            width: `${sticker.w}%`,
            aspectRatio: sticker.aspectRatio ?? "1 / 1",
            transform: `rotate(${sticker.rotate ?? 0}deg)`,
            opacity: sticker.opacity ?? 1,
            zIndex: sticker.zIndex ?? 6,
          }}
        >
          {sticker.kind === "image" && sticker.src ? (
            <img
              src={sticker.src}
              alt={sticker.alt}
              draggable={false}
              loading={eagerImages ? "eager" : "lazy"}
              decoding="async"
            />
          ) : sticker.motif ? (
            <JournalStickerSvg motif={sticker.motif} className="jsc-sticker-svg" />
          ) : null}
        </div>
      ))}
    </div>
  );
}
