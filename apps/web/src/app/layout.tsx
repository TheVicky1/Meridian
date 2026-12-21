import type { Metadata } from "next";
import localFont from "next/font/local";
import { ToastProvider } from "@/components/ui";
import "./globals.css";

// Fonts are bundled (latin, variable, SIL OFL 1.1; see fonts/OFL.txt) instead of fetched from
// Google Fonts at build time, so `next build` and the Docker image build need no network.
const spaceGrotesk = localFont({ src: "./fonts/SpaceGrotesk.woff2", weight: "300 700", variable: "--font-space-grotesk", display: "swap" });
const instrumentSans = localFont({ src: "./fonts/InstrumentSans.woff2", weight: "400 700", variable: "--font-instrument-sans", display: "swap" });
const jetbrainsMono = localFont({ src: "./fonts/JetBrainsMono.woff2", weight: "100 800", variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Meridian Explorer", template: "%s · Meridian" },
  description: "Recorded sessions, behaviour drift alarms, replays and circuit breakers for your AI agents.",
  icons: { icon: "/favicon.png", shortcut: "/favicon.png", apple: "/favicon.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${instrumentSans.variable} ${jetbrainsMono.variable}`}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
