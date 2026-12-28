import type { Metadata } from "next";
import CharacterVaultView from "~/components/views/character-vault";

export const metadata: Metadata = {
  title: "Cast",
  description:
    "Manage casting dossiers, visual references, and AI avatars with cross-episode consistency.",
};

export default function Page() {
  return <CharacterVaultView />;
}
