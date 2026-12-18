"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import FlipCard from "@/components/inspiration/FlipCard";
import PromptCategoryEmblem from "@/components/inspiration/PromptCategoryEmblem";
import GuestSavePromptModal from "@/components/GuestSavePromptModal";
import JournalSelectionModal from "@/components/journal/JournalSelectionModal";
import { useAuth } from "@/hooks/useAuth";
import {
  computeServerClockOffset,
  getAuthoritativeUtcNow,
  scheduleNextUtcMidnightRefresh,
} from "@/lib/daily-prompt-clock";
import {
  getPromptCategoryCssVars,
  getPromptCategoryVisual,
} from "@/lib/prompt-category-visuals";
import {
  buildJournalWritePromptHref,
  getDailyPrompt,
  getUtcDateKey,
  type JournalPrompt,
} from "@/lib/prompts";
import { api } from "@/services/api";

function formatDeskPromptUtcDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Interactive daily reflection prompt card displayed on My Desk beside the leather notebook.
 * Uses the backend's authoritative UTC time and a global 100-day rotation across all 10 categories
 * so every user receives the exact same prompt each UTC day.
 */
export default function DailyPromptCard() {
  const router = useRouter();
  const { user } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [dailyPrompt, setDailyPrompt] = useState<JournalPrompt | null>(null);
  const [dateBadge, setDateBadge] = useState<string>("DAILY REFLECTION");
  const [isFlipped, setIsFlipped] = useState(false);
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [guestPromptOpen, setGuestPromptOpen] = useState(false);

  const clockOffsetRef = useRef(0);
  const lastSyncedAtRef = useRef(0);
  const lastUtcDateKeyRef = useRef("");

  const applyPromptFromClock = useCallback(() => {
    const utcNow = getAuthoritativeUtcNow(clockOffsetRef.current);
    lastUtcDateKeyRef.current = getUtcDateKey(utcNow);
    setDailyPrompt(getDailyPrompt(utcNow));
    setDateBadge(`DAILY REFLECTION · ${formatDeskPromptUtcDate(utcNow).toUpperCase()}`);
  }, []);

  useEffect(() => {
    let active = true;
    let disposeSchedule: (() => void) | null = null;

    const rearmMidnightSchedule = () => {
      if (!active) return;
      disposeSchedule?.();
      disposeSchedule = scheduleNextUtcMidnightRefresh({
        getNow: () => getAuthoritativeUtcNow(clockOffsetRef.current),
        onBoundary: () => {
          if (!active) return;
          applyPromptFromClock();
          void syncFromServerTime(false);
        },
      });
    };

    const syncFromServerTime = async (rearmAfter = true) => {
      try {
        const clientBeforeMs = Date.now();
        const serverTime = await api.time.getUtcTime();
        const clientAfterMs = Date.now();
        if (!active) return;
        if (serverTime?.utcTimestamp) {
          const midpointMs = Math.round((clientBeforeMs + clientAfterMs) / 2);
          clockOffsetRef.current = computeServerClockOffset(
            serverTime.utcTimestamp,
            midpointMs
          );
          lastSyncedAtRef.current = clientAfterMs;
        }
      } catch {
        // Keep existing offset / client UTC fallback if server time is transiently unreachable
      }

      if (!active) return;
      applyPromptFromClock();
      if (rearmAfter) {
        rearmMidnightSchedule();
      }
    };

    applyPromptFromClock();
    setMounted(true);
    rearmMidnightSchedule();
    void syncFromServerTime(true);

    const handleResume = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const prevKey = lastUtcDateKeyRef.current;
      const utcNow = getAuthoritativeUtcNow(clockOffsetRef.current);
      const currentKey = getUtcDateKey(utcNow);
      const staleClock = Date.now() - lastSyncedAtRef.current > 15 * 60 * 1000;

      applyPromptFromClock();
      if (currentKey !== prevKey || staleClock) {
        void syncFromServerTime(true);
      } else {
        rearmMidnightSchedule();
      }
    };

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);

    return () => {
      active = false;
      disposeSchedule?.();
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("focus", handleResume);
    };
  }, [applyPromptFromClock]);

  const handleWriteAboutTheme = () => {
    if (!dailyPrompt) return;
    if (!user?.id) {
      setGuestPromptOpen(true);
      return;
    }
    setJournalModalOpen(true);
  };

  const visual = getPromptCategoryVisual(dailyPrompt?.slug);
  const categoryVars = getPromptCategoryCssVars(dailyPrompt?.slug);

  const frontFace = (
    <div className="daily-prompt-face daily-prompt-face--front">
      <div className="daily-prompt-frame">
        <div className="daily-prompt-top-meta">
          <span className="daily-prompt-kicker">{dateBadge}</span>
          {mounted && dailyPrompt && (
            <span className="daily-prompt-front-cat-pill">
              <span className="daily-prompt-front-cat-dot" aria-hidden="true" />
              <span>{dailyPrompt.category}</span>
            </span>
          )}
        </div>

        <div className="daily-prompt-emblem" aria-hidden="true">
          <PromptCategoryEmblem slug={dailyPrompt?.slug} size={44} />
        </div>

        <div className="daily-prompt-front-copy">
          <h2 className="daily-prompt-front-title">Today&apos;s Prompt</h2>
          <p className="daily-prompt-front-subtitle">
            One quiet question set aside for today&apos;s page.
          </p>
        </div>

        <div className="daily-prompt-turn-cue">
          <span className="daily-prompt-turn-pill">
            <span>Turn card</span>
            <span aria-hidden="true">↻</span>
          </span>
        </div>
      </div>
    </div>
  );

  const backFace = (
    <div className="daily-prompt-face daily-prompt-face--back">
      <div className="daily-prompt-back-frame">
        <div className="daily-prompt-back-head">
          <span className="daily-prompt-back-category">
            <PromptCategoryEmblem slug={dailyPrompt?.slug} size={13} />
            <span>{dailyPrompt ? dailyPrompt.category : "Today's Prompt"}</span>
          </span>
          {dailyPrompt && (
            <span className="daily-prompt-back-id">
              #{String(dailyPrompt.id).padStart(2, "0")}
            </span>
          )}
        </div>

        <div className="daily-prompt-back-rule" aria-hidden="true">
          <span
            className="daily-prompt-back-dot"
            style={{ backgroundColor: visual.accentColor }}
          />
        </div>

        <div className="daily-prompt-back-body">
          <p className="daily-prompt-back-question">
            {mounted && dailyPrompt
              ? `“${dailyPrompt.prompt}”`
              : "Opening today's reflection prompt…"}
          </p>
        </div>

        {mounted && dailyPrompt && (
          <div className="daily-prompt-back-actions">
            <button
              type="button"
              className="daily-prompt-write-btn"
              data-flip-ignore=""
              aria-label={`Write About This Theme — choose a Journal to write in Writing Mode with prompt #${dailyPrompt.id}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleWriteAboutTheme();
              }}
            >
              <span>Write About This Theme</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        )}

        <div className="daily-prompt-back-footer">
          <span className="daily-prompt-back-label">Today&apos;s Prompt</span>
          <span className="daily-prompt-back-flip">Flip back ↻</span>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="desk-daily-prompt-wrap"
      style={categoryVars as React.CSSProperties}
      data-prompt-category={visual.slug}
      data-cover-tone={visual.isDarkCover ? "dark" : "light"}
    >
      <div className="desk-daily-prompt-card-slot">
        <FlipCard
          front={frontFace}
          back={backFace}
          flipped={isFlipped}
          onFlipChange={setIsFlipped}
          axis="y"
          flipOnClick
          draggable
          dragDistance={0}
          tilt
          tiltMax={12}
          hoverScale={1.03}
          perspective={1100}
          stiffness={170}
          damping={20}
          width="100%"
          height="100%"
          radius={18}
          background={visual.primaryColor}
          color={visual.coverTextColor}
          shadow
          shadowColor="#060200"
          shadowOpacity={0.6}
          ariaLabel={
            isFlipped && dailyPrompt
              ? `Today's prompt: ${dailyPrompt.prompt}. Category: ${dailyPrompt.category}. Activate to flip back.`
              : "Today's Prompt card. Activate to flip and reveal today's reflection question."
          }
          className="desk-daily-prompt-flipcard"
        />
      </div>

      <JournalSelectionModal
        isOpen={journalModalOpen}
        prompt={dailyPrompt}
        onClose={() => setJournalModalOpen(false)}
        onSelectJournal={(notebook) => {
          setJournalModalOpen(false);
          if (!dailyPrompt) return;
          router.push(
            buildJournalWritePromptHref(dailyPrompt.id, {
              notebookId: notebook.id,
              target: "next-blank",
            })
          );
        }}
      />

      <GuestSavePromptModal
        isOpen={guestPromptOpen}
        onClose={() => setGuestPromptOpen(false)}
        variant="notebook-open"
      />
    </div>
  );
}
