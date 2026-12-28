import type { Metadata } from "next";
import LoginView from "~/components/views/login";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in with Google to access your Story Verse workspace.",
};

export default function Page() {
  return <LoginView />;
}
