import type { Metadata } from "next";
import StoryCreationView from "~/components/views/story-creation";

export const metadata: Metadata = {
  title: "Story Brief",
  description:
    "Compose your story premise with a live production treatment preview before drafting outlines.",
};

export default function Page() {
  return <StoryCreationView />;
}
