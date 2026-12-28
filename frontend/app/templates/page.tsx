import type { Metadata } from "next";
import TemplatesView from "~/components/views/templates";

export const metadata: Metadata = {
  title: "Templates",
  description: "Editorial narrative blueprints ready to load into Story Creation.",
};

export default function Page() {
  return <TemplatesView />;
}
