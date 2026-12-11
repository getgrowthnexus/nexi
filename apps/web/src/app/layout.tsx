import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "@/components/theme";
import { THEME_BOOT } from "@/components/appearance";

/**
 * Manrope, the Growth Nexus brand font (one family for UI and headings). Self-hosted like the portal does
 * (growth-nexus src/app/fonts): the build never depends on Google Fonts, and one variable file covers 400-800.
 */
const manrope = localFont({
  src: "./fonts/Manrope-latin-variable.woff2",
  weight: "400 800",
  style: "normal",
  variable: "--font-manrope",
  display: "swap",
  fallback: ["-apple-system", "BlinkMacSystemFont", "Segoe UI", "system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Nexi",
  description: "Your agents, clients and approvals in one place.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1e3d3" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1411" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${manrope.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-full bg-cream text-ink">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
