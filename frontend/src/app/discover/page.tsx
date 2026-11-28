"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import InspirationsGalleryPage from "@/components/inspiration/InspirationsGalleryPage";

function InspirationsContent() {
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const category = searchParams.get("category") ?? "all";
  return <InspirationsGalleryPage initialCategory={category} initialQuery={q} />;
}

export default function DiscoverPage() {
  return (
    <Suspense
      fallback={
        <div className="inspirations-shell">
          <p className="inspirations-intro" style={{ textAlign: "center" }}>
            Opening the prompt gallery…
          </p>
        </div>
      }
    >
      <InspirationsContent />
    </Suspense>
  );
}
