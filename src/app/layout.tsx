import type { Metadata, Viewport } from "next";
import { Fraunces, Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ResearchRunner } from "@/components/research/ResearchRunner";
import { SaveStatus } from "@/components/SaveStatus";
import { TrialNotice } from "@/components/TrialNotice";
import { ContactFooter } from "@/components/ContactFooter";

const display = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Entrepreneurial Investigator — Don't validate your idea. Investigate it.",
  description:
    "Take an idea from a vague thought to a clearer, evidence-backed understanding and a concrete next action. Investigate it by talking to different perspectives.",
  applicationName: "Entrepreneurial Investigator",
  icons: { icon: "/icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#F7F4EE",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} ${mono.variable}`}
    >
      <body>
        {children}
        {/* who to reach, at the bottom of every page */}
        <ContactFooter />
        {/* your research team keeps working in the background, wherever you are */}
        <ResearchRunner />
        {/* your ideas are saved to your account: say so when it matters */}
        <SaveStatus />
        {/* the trial's been used up: say so once, plainly */}
        <TrialNotice />
      </body>
    </html>
  );
}
