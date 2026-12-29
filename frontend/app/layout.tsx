import type { Metadata } from "next";
import "@fontsource/geist/400.css";
import "@fontsource/geist/500.css";
import "@fontsource/geist/600.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "./globals.css";
import "./design-system.css";
import "./polish.css";
import "./auth.css";
export const metadata: Metadata = {
  title: "RiskLens AI — Intelligent Risk. Informed Decisions.",
  description:
    "An independent educational platform for explainable transaction screening and internal control reviews.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
