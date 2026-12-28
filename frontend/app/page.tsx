import type { Metadata } from "next";
import HomeView from "~/components/views/home";

export const metadata: Metadata = {
  title: "Overview",
  description:
    "Editorial filmmaking workspace for stories, scripts, casting, storyboards, and publishing.",
};

export default function Page() {
  return <HomeView />;
}
