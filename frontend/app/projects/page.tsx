import type { Metadata } from "next";
import ProjectsView from "~/components/views/projects";

export const metadata: Metadata = {
  title: "My Projects",
  description: "Browse, search, and manage every story in your library.",
};

export default function Page() {
  return <ProjectsView />;
}
