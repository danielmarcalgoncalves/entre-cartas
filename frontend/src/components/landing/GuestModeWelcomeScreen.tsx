"use client";

import React, { useState } from "react";
import { BetweenLettersSealIcon } from "@/components/auth/AuthSessionLoadingScreen";
import "./guest-welcome.css";

export interface GuestModeWelcomeScreenProps {
  onContinueAsGuest: () => void;
  onLogin: () => void;
  onSignUp: () => void;
}

export function GuestModeWelcomeScreen({
  onContinueAsGuest,
  onLogin,
  onSignUp,
}: GuestModeWelcomeScreenProps) {
  const [navigating, setNavigating] = useState(false);

  const handleAction = (cb: () => void) => {
    if (navigating) return;
    setNavigating(true);
    cb();
  };

  return (
    <div
      className="bl-guest-welcome-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bl-guest-welcome-title"
    >
      <div className="bl-guest-welcome-card">
        <div className="bl-guest-welcome-brand">
          <BetweenLettersSealIcon className="bl-guest-welcome-seal" />
          <span className="bl-guest-welcome-wordmark">between letters</span>
        </div>

        <h1 id="bl-guest-welcome-title" className="bl-guest-welcome-title">
          You&apos;re exploring Between Letters
        </h1>

        <p className="bl-guest-welcome-desc">
          Welcome to Test Mode. Take a moment to explore your Journal, experiment
          with writing, and discover the experience.
        </p>

        <div className="bl-guest-welcome-notice" role="note">
          <svg
            className="bl-guest-welcome-notice-icon"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <line x1="12" y1="8" x2="12" y2="12.5" />
            <circle cx="12" cy="16" r="0.8" fill="currentColor" stroke="none" />
          </svg>
          <p className="bl-guest-welcome-notice-text">
            Nothing you write or add during this session will be permanently saved.
            Your content will be lost when you leave this temporary experience.
          </p>
        </div>

        <div className="bl-guest-welcome-actions">
          <button
            type="button"
            className="bl-guest-welcome-primary"
            autoFocus
            disabled={navigating}
            onClick={() => handleAction(onContinueAsGuest)}
          >
            Continue as Guest
          </button>

          <div className="bl-guest-welcome-secondary-row">
            <button
              type="button"
              className="bl-guest-welcome-secondary"
              disabled={navigating}
              onClick={() => handleAction(onLogin)}
            >
              Log In
            </button>
            <button
              type="button"
              className="bl-guest-welcome-secondary"
              disabled={navigating}
              onClick={() => handleAction(onSignUp)}
            >
              Sign Up
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default GuestModeWelcomeScreen;
