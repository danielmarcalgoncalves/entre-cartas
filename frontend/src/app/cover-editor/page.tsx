"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import JournalCoverEditor from "@/components/cover/JournalCoverEditor";
import {
  parseCoverEditorReturnMode,
  parseCoverEditorReturnPage,
} from "@/lib/journal-cover-navigation";

function CoverEditorRouteInner() {
  const searchParams = useSearchParams();
  const notebookId = searchParams.get("id");
  const createMode = searchParams.get("create") === "1";
  const fromSource = searchParams.get("from");
  const returnMode = parseCoverEditorReturnMode(searchParams.get("mode"));
  const returnPage = parseCoverEditorReturnPage(searchParams.get("page"));

  return (
    <div className="home-journal-experience">
      <JournalCoverEditor
        notebookIdParam={notebookId}
        createModeParam={createMode}
        fromParam={fromSource}
        returnModeParam={returnMode}
        returnPageParam={returnPage}
      />
    </div>
  );
}

export default function CoverEditorPage() {
  return (
    <Suspense
      fallback={
        <div
          className="home-journal-experience"
          style={{
            minHeight: "70vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--serif-title, Georgia, serif)",
            fontSize: "19px",
            opacity: 0.8,
          }}
        >
          Loading Cover Studio...
        </div>
      }
    >
      <CoverEditorRouteInner />
    </Suspense>
  );
}
