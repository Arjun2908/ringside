import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/outfit/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Ringside", template: "%s · Ringside" },
  description: "A personal analytics companion for your ring data.",
  appleWebApp: { capable: true, title: "Ringside", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080b12",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Theme is a cookie so the right one is in the very first paint: dark unless the person chose otherwise.
  const saved = (await cookies()).get("rs_theme")?.value;
  const theme = saved === "light" || saved === "auto" ? saved : "dark";
  return (
    <html lang="en" data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
