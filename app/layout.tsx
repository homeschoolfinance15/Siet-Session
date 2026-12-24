import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Inter, Dancing_Script } from "next/font/google";
import { Toaster } from "sonner";
import { OrgProvider } from "@/components/org-provider";
import { getOrg } from "@/lib/org";
import { DEFAULT_BRAND_COLOR } from "@/lib/org-defaults";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const script = Dancing_Script({ subsets: ["latin"], variable: "--font-script", weight: ["600"] });

export async function generateMetadata(): Promise<Metadata> {
  await connection(); // settings can change at any time, so never bake them into a prerendered page
  const org = await getOrg();
  const icon = (size: number) => `/branding/icon/${size}?v=${org.logoVersion ?? "0"}`;
  return {
    title: { default: [org.appName, org.name].filter(Boolean).join(" · "), template: `%s · ${org.appName}` },
    description: `Log sessions and sign session notes${org.name ? ` for ${org.name}` : ""}`,
    applicationName: org.appName,
    appleWebApp: { capable: true, title: org.appName, statusBarStyle: "default" },
    robots: { index: false, follow: false },
    icons: { icon: icon(192), apple: icon(180) },
  };
}

export async function generateViewport(): Promise<Viewport> {
  await connection();
  return {
    themeColor: (await getOrg()).brandColor ?? DEFAULT_BRAND_COLOR,
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const { appName, childIdLabel, staffTerm, timeZone, brandColor } = await getOrg();
  const colors = brandColor ? ({ "--primary": brandColor, "--ring": brandColor } as CSSProperties) : undefined;
  return (
    <html lang="en" className={`${inter.variable} ${script.variable}`} style={colors}>
      <body className="min-h-dvh font-sans">
        <OrgProvider terms={{ appName, childIdLabel, staffTerm, timeZone }}>{children}</OrgProvider>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
