"use client";

import React, { useCallback, useEffect, useRef } from "react";
import gsap from "gsap";
import JournalCoverSurface from "@/components/cover/JournalCoverSurface";
import type { NotebookCoverDesign } from "@/lib/cover-design";
import "./desk-journal-object.css";

function rotateScreenToLocal(
  sx: number,
  sy: number,
  parentRotationDeg: number
): { x: number; y: number } {
  if (!parentRotationDeg) return { x: sx, y: sy };
  const rad = (parentRotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: Math.round((sx * c + sy * s) * 100) / 100,
    y: Math.round((-sx * s + sy * c) * 100) / 100,
  };
}

export interface DeskJournalObjectProps {
  coverDesign: NotebookCoverDesign;
  coverColorId: string;
  explicitCoverScale?: number;
  restRotationDeg?: number;
  parentRotationDeg?: number;
  hoverEnabled?: boolean;
  isFocused?: boolean;
  isExternalHover?: boolean;
  animateShadowBlur?: boolean;
  variant?: "desk" | "collection";
  className?: string;
}

function DeskJournalObjectInner({
  coverDesign,
  coverColorId,
  explicitCoverScale,
  restRotationDeg = -1.8,
  parentRotationDeg = 0,
  hoverEnabled = true,
  isFocused = false,
  isExternalHover = false,
  animateShadowBlur = true,
  variant = "desk",
  className = "",
}: DeskJournalObjectProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const visualRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const hasMountedRef = useRef(false);
  const prevFocusedRef = useRef(isFocused);
  const isPointerHoveredRef = useRef(false);

  const getRestShadowOffset = useCallback(() => {
    if (isFocused) {
      return { x: 14, y: 26 };
    }
    return rotateScreenToLocal(8, 14, parentRotationDeg);
  }, [isFocused, parentRotationDeg]);

  const applyHoverAnimation = useCallback(
    (hovering: boolean) => {
      const visual = visualRef.current;
      const shadow = shadowRef.current;
      const stage = stageRef.current;
      if (!visual || !shadow) return;

      if (hovering) {
        stage?.classList.add("is-book-hovered");
      } else {
        stage?.classList.remove("is-book-hovered");
      }

      if (typeof window === "undefined") return;
      const prefersReducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;

      if (prefersReducedMotion) {
        return;
      }

      gsap.killTweensOf([visual, shadow]);

      if (hovering) {
        const lift = rotateScreenToLocal(0, -14, parentRotationDeg);
        const shadowHover = rotateScreenToLocal(16, 26, parentRotationDeg);

        gsap.to(visual, {
          x: lift.x,
          y: lift.y,
          scale: 1.032,
          rotation: restRotationDeg + 1.4,
          rotationY: -6,
          rotationX: 3.5,
          transformPerspective: 1100,
          duration: 0.38,
          ease: "power2.out",
        });

        gsap.to(shadow, {
          x: shadowHover.x,
          y: shadowHover.y,
          scale: 1.06,
          rotation: restRotationDeg + 1.4,
          opacity: 0.9,
          ...(animateShadowBlur ? { filter: "blur(22px)" } : {}),
          duration: 0.38,
          ease: "power2.out",
        });
      } else {
        const restShadow = getRestShadowOffset();
        gsap.to(visual, {
          x: 0,
          y: 0,
          scale: 1,
          rotation: restRotationDeg,
          rotationY: 0,
          rotationX: 0,
          duration: 0.44,
          ease: "power2.out",
        });

        gsap.to(shadow, {
          x: restShadow.x,
          y: restShadow.y,
          scale: 1,
          rotation: restRotationDeg,
          opacity: 0.82,
          ...(animateShadowBlur ? { filter: "blur(16px)" } : {}),
          duration: 0.44,
          ease: "power2.out",
        });
      }
    },
    [animateShadowBlur, getRestShadowOffset, parentRotationDeg, restRotationDeg]
  );

  // Set or smoothly update resting transforms when rest orientation or focus changes
  useEffect(() => {
    const visual = visualRef.current;
    const shadow = shadowRef.current;
    const stage = stageRef.current;
    if (!visual || !shadow) return;

    const restShadow = getRestShadowOffset();
    const focusChanged = prevFocusedRef.current !== isFocused;
    prevFocusedRef.current = isFocused;

    if (isFocused) {
      stage?.classList.remove("is-book-hovered");
      isPointerHoveredRef.current = false;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    gsap.killTweensOf([visual, shadow]);

    if (!hasMountedRef.current || prefersReducedMotion || !focusChanged) {
      hasMountedRef.current = true;
      gsap.set(visual, {
        x: 0,
        y: 0,
        scale: 1,
        rotation: restRotationDeg,
        rotationX: 0,
        rotationY: 0,
        transformOrigin: "50% 50%",
      });
      gsap.set(shadow, {
        x: restShadow.x,
        y: restShadow.y,
        scale: isFocused ? 1.05 : 1,
        rotation: restRotationDeg,
        opacity: isFocused ? 0.9 : 0.82,
        ...(animateShadowBlur
          ? { filter: isFocused ? "blur(22px)" : "blur(16px)" }
          : {}),
        transformOrigin: "50% 50%",
      });
      return;
    }

    const duration = isFocused ? 0.36 : 0.46;
    gsap.to(visual, {
      x: 0,
      y: 0,
      scale: 1,
      rotation: restRotationDeg,
      rotationX: 0,
      rotationY: 0,
      duration,
      ease: "power2.out",
    });
    gsap.to(shadow, {
      x: restShadow.x,
      y: restShadow.y,
      scale: isFocused ? 1.05 : 1,
      rotation: restRotationDeg,
      opacity: isFocused ? 0.9 : 0.82,
      ...(animateShadowBlur
        ? { filter: isFocused ? "blur(22px)" : "blur(16px)" }
        : {}),
      duration,
      ease: "power2.out",
    });
  }, [animateShadowBlur, getRestShadowOffset, isFocused, restRotationDeg]);

  // Sync keyboard focus hover trigger from parent (e.g., My Desk Link :focus)
  useEffect(() => {
    if (!hoverEnabled || isFocused) return;
    if (isExternalHover) {
      applyHoverAnimation(true);
    } else if (!isPointerHoveredRef.current) {
      applyHoverAnimation(false);
    }
  }, [applyHoverAnimation, hoverEnabled, isExternalHover, isFocused]);

  // Clean up GSAP tweens on unmount
  useEffect(() => {
    const visual = visualRef.current;
    const shadow = shadowRef.current;
    return () => {
      if (visual || shadow) {
        gsap.killTweensOf([visual, shadow].filter(Boolean));
      }
    };
  }, []);

  const handleMouseEnter = () => {
    if (!hoverEnabled || isFocused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia &&
      !window.matchMedia("(hover: hover)").matches
    ) {
      return;
    }
    isPointerHoveredRef.current = true;
    applyHoverAnimation(true);
  };

  const handleMouseLeave = () => {
    isPointerHoveredRef.current = false;
    if (isFocused) return;
    applyHoverAnimation(false);
  };

  const stageClasses = [
    "desk-journal-object-stage",
    variant === "collection" ? "is-collection-mode" : "",
    isFocused ? "is-focused" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={stageRef}
      className={stageClasses}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div ref={shadowRef} className="desk-journal-shadow" aria-hidden="true" />
      <div
        ref={visualRef}
        className={`desk-journal-visual desk-heirloom-book desk-heirloom-book--${coverColorId}`}
      >
        {/* 1. Back Hardcover Board & Cream Deckled Paper Edges */}
        <span className="desk-book__backboard" aria-hidden="true" />
        <span className="desk-book__pages-right" aria-hidden="true" />
        <span className="desk-book__pages-bottom" aria-hidden="true" />

        {/* 2. Silk Bookmark Ribbon */}
        <span className="desk-book__silk-ribbon" aria-hidden="true" />

        {/* 3. Shared Pure-CSS Cover Surface (blank or user-customized) */}
        <div className="desk-book__leather-cover">
          <JournalCoverSurface
            coverDesign={coverDesign}
            fallbackColorId={coverColorId}
            readonly
            explicitScale={explicitCoverScale}
          />

          {/* Right Fore-Edge Antique Brass Clasp */}
          <span className="desk-book__brass-clasp" aria-hidden="true">
            <span className="desk-book__clasp-rivet" />
            <span className="desk-book__clasp-lock" />
            <span className="desk-book__clasp-rivet" />
          </span>
        </div>
      </div>
    </div>
  );
}

const DeskJournalObject = React.memo(DeskJournalObjectInner);
export default DeskJournalObject;
