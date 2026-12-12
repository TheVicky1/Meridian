import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Meridian | Black Box Recorder & Drift Detector for AI Agents",
  description:
    "Detect silent AI provider drift, fingerprint agent actions, run write-safe replays, and protect production traffic.",
  icons: {
    icon: "/meridian-logo.png",
    shortcut: "/meridian-logo.png",
    apple: "/meridian-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
