import type { Metadata } from "next";
import ProductionStudioView from "~/components/views/production-studio";

export const metadata: Metadata = {
  title: "Board & Render",
  description:
    "Cinema lightbox monitor and filmstrip contact sheet for storyboarding and AI video rendering.",
};

export default function Page() {
  return <ProductionStudioView />;
}
