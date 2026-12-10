"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import FlipCard from "@/components/inspiration/FlipCard";
import PromptCategoryEmblem from "@/components/inspiration/PromptCategoryEmblem";
import {
  getPromptCategoryCssVars,
  getPromptCategoryVisual,
} from "@/lib/prompt-category-visuals";
import {
  buildJournalWritePromptHref,
  getDailyPrompt,
  type JournalPrompt,
} from "@/lib/prompts";

function formatDeskPromptDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

/**
 * Interactive daily reflection prompt card displayed on My Desk beside the leather notebook.
 * Always resolves deterministically from the user's local calendar date via prompts.json.
 */
export default function DailyPromptCard() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [dailyPrompt, setDailyPrompt] = useState<JournalPrompt | null>(null);
  const [dateBadge, setDateBadge] = useState<string>("DAILY REFLECTION");
  const [isFlipped, setIsFlipped] = useState(false);

  useEffect(() => {
    const syncDailyPrompt = () => {
      const now = new Date();
      setDailyPrompt(getDailyPrompt(now));
      setDateBadge(`DAILY REFLECTION · ${formatDeskPromptDate(now).toUpperCase()}`);
    };

    syncDailyPrompt();
    setMounted(true);

    // Refresh automatically if the tab remains open across local midnight
    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      2
    );
    const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const timer = window.setTimeout(syncDailyPrompt, msUntilMidnight);
    const handleVisibility = () => {
      if (!document.hidden) syncDailyPrompt();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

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
              aria-label={`Write About This Theme — open Journal in Writing Mode with prompt #${dailyPrompt.id}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                router.push(buildJournalWritePromptHref(dailyPrompt.id));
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
    </div>
  );
}
