"use client";

import React, { useState } from "react";
import DeskJournalObject from "@/components/journal/DeskJournalObject";
import { COVER_CANVAS_WIDTH } from "@/lib/cover-design";
import {
  COLLECTION_BOOK_NATIVE_HEIGHT,
  COLLECTION_BOOK_NATIVE_WIDTH,
  type FocusedJournalTransform,
  type ProjectedCollectionItem,
} from "@/lib/collection-layout";

export interface CollectionJournalCardProps {
  projected: ProjectedCollectionItem;
  isSelected: boolean;
  isClosing: boolean;
  isNewlyAdded: boolean;
  anySelected: boolean;
  selectedTransform: FocusedJournalTransform | null;
  anchorRef: (el: HTMLDivElement | null) => void;
  onSelect: (journalId: string, anchorEl: HTMLDivElement) => void;
}

const COVER_EXPLICIT_SCALE = COLLECTION_BOOK_NATIVE_WIDTH / COVER_CANVAS_WIDTH;

function CollectionJournalCardInner({
  projected,
  isSelected,
  isClosing,
  isNewlyAdded,
  anySelected,
  selectedTransform,
  anchorRef,
  onSelect,
}: CollectionJournalCardProps) {
  const [isKeyboardFocused, setIsKeyboardFocused] = useState(false);
  const localAnchorRef = React.useRef<HTMLDivElement | null>(null);
  const { item, centerX, centerY, visualScale, rotationDeg, zIndex } = projected;

  const setAnchorRef = (el: HTMLDivElement | null) => {
    localAnchorRef.current = el;
    anchorRef(el);
  };

  const anchorLeft = Math.round(centerX - COLLECTION_BOOK_NATIVE_WIDTH / 2);
  const anchorTop = Math.round(centerY - COLLECTION_BOOK_NATIVE_HEIGHT / 2);

  const cssVars = {
    left: `${anchorLeft}px`,
    top: `${anchorTop}px`,
    "--base-z": zIndex,
    "--base-rot": `${rotationDeg}deg`,
    "--base-scale": visualScale,
    "--sel-dx":
      (isSelected || isClosing) && selectedTransform
        ? `${selectedTransform.deltaX}px`
        : "0px",
    "--sel-dy":
      (isSelected || isClosing) && selectedTransform
        ? `${selectedTransform.deltaY}px`
        : "0px",
    "--sel-scale":
      isSelected && selectedTransform ? selectedTransform.scale : visualScale,
  } as React.CSSProperties;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isSelected) {
      return;
    }
    if (!anySelected && localAnchorRef.current) {
      onSelect(item.id, localAnchorRef.current);
    }
  };

  const anchorClassNames = [
    "mc-journal-anchor",
    isSelected ? "is-selected" : "",
    isClosing ? "is-closing" : "",
    isNewlyAdded ? "is-newly-added" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={setAnchorRef} className={anchorClassNames} style={cssVars}>
      <button
        type="button"
        className="mc-journal-mover"
        onClick={handleClick}
        onFocus={() => setIsKeyboardFocused(true)}
        onBlur={() => setIsKeyboardFocused(false)}
        aria-pressed={isSelected}
        aria-label={
          isSelected
            ? `Focused journal "${item.title}" — choose Write, View, or Edit Cover below`
            : `Journal "${item.title}" — ${item.pageCount} ${
                item.pageCount === 1 ? "page" : "pages"
              }. Click to bring forward`
        }
        title={`${item.title} · ${item.pageCount} ${
          item.pageCount === 1 ? "page" : "pages"
        }`}
        tabIndex={anySelected && !isSelected ? -1 : 0}
      >
        <DeskJournalObject
          variant="collection"
          coverDesign={item.coverDesign}
          coverColorId={item.coverColor}
          explicitCoverScale={COVER_EXPLICIT_SCALE}
          restRotationDeg={0}
          parentRotationDeg={isSelected ? 0 : rotationDeg}
          hoverEnabled={!anySelected && !isClosing}
          isFocused={isSelected}
          isExternalHover={isKeyboardFocused && !anySelected && !isClosing}
          animateShadowBlur={false}
        />
      </button>
    </div>
  );
}

const CollectionJournalCard = React.memo(CollectionJournalCardInner);
export default CollectionJournalCard;
