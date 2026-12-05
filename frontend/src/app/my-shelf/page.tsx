import type { Metadata } from "next";
import MyShelfPage from "@/components/MyShelfPage";

export const metadata: Metadata = {
  title: "My Collection — Personal Journals",
  description:
    "Explore, hover, and open all your personal hardbound leather journals arranged across your collection table.",
};

export default function MyShelfRoutePage() {
  return <MyShelfPage />;
}
