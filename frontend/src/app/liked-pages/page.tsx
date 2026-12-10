import type { Metadata } from "next";
import LikedPagesView from "@/components/liked-pages/LikedPagesView";

export const metadata: Metadata = {
  title: "Liked Pages — Kept Journal Pages",
  description:
    "Browse the journal pages you marked with a personal Like seal and return directly to any page in Writing Mode.",
};

export default function LikedPagesRoutePage() {
  return <LikedPagesView />;
}
