import type { Metadata, Viewport } from "next";
import { AppShell } from "~/components/app-shell";
import { AuthProvider } from "~/components/auth-provider";
import { StoryVerseProvider } from "~/context/storyverse-context";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Story Verse — Studio",
    template: "%s — Story Verse",
  },
  description:
    "Editorial filmmaking workspace for stories, scripts, casting, storyboards, and publishing.",
};

export const viewport: Viewport = {
  themeColor: "#FCFCFA",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Courier+Prime:ital,wght@0,400;0,700;1,400&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400;1,6..72,500&display=swap"
        />
      </head>
      <body className="bg-sv-bg text-sv-text min-h-dvh antialiased selection:bg-[#fbd7c8] selection:text-[#111110]">
        <AuthProvider>
          <StoryVerseProvider>
            <AppShell>{children}</AppShell>
          </StoryVerseProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
