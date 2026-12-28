import type { Metadata } from "next";
import ScriptStudioView from "~/components/views/script-studio";

export const metadata: Metadata = {
  title: "Script Studio",
  description:
    "Authentic screenplay desk for reviewing outlines, editing scenes, verifying continuity, and exporting scripts.",
};

export default function Page() {
  return <ScriptStudioView />;
}
