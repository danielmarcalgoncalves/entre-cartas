"use client";

import React, { forwardRef } from "react";
import JournalSpreadCarousel from "@/components/ui/journal-spread-carousel";
import { LANDING_JOURNAL_SPREADS } from "@/data/landing-journal-spreads";

export interface LandingJournalShowcaseProps {
  id?: string;
  className?: string;
}

export const LandingJournalShowcase = forwardRef<
  HTMLDivElement,
  LandingJournalShowcaseProps
>(({ id = "journal", className = "" }, ref) => {
  return (
    <div
      ref={ref}
      id={id}
      className={`landing-journal-showcase ${className}`.trim()}
      aria-label="Interactive showcase of open Between Letters journals"
    >
      <div className="landing-journal-stage">
        <JournalSpreadCarousel
          spreads={LANDING_JOURNAL_SPREADS}
          initialIndex={3}
          autoPlay={4200}
          height="100%"
          showChrome={false}
          ariaLabel="Between Letters sample journals"
        />
      </div>
    </div>
  );
});

LandingJournalShowcase.displayName = "LandingJournalShowcase";

export default LandingJournalShowcase;
