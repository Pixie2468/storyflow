import type { Metadata } from "next";
import ProfileView from "~/components/views/profile";

export const metadata: Metadata = {
  title: "Profile",
  description:
    "Manage your creator profile, review your stories and drafts, and connect your Google account.",
};

export default function Page() {
  return <ProfileView />;
}
