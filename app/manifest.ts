import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getOrg } from "@/lib/org";
import { DEFAULT_BRAND_COLOR } from "@/lib/org-defaults";

/** Installable web app (Add to Home Screen). No offline caching: notes contain student data. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  await connection();
  const org = await getOrg();
  const v = org.logoVersion ?? "0";
  return {
    name: org.appName,
    short_name: org.appName,
    description: `Log sessions and sign session notes${org.name ? ` for ${org.name}` : ""}`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f8fc",
    theme_color: org.brandColor ?? DEFAULT_BRAND_COLOR,
    icons: [
      { src: `/branding/icon/192?v=${v}`, sizes: "192x192", type: "image/png" },
      { src: `/branding/icon/512?v=${v}`, sizes: "512x512", type: "image/png" },
      { src: `/branding/icon/512?maskable=1&v=${v}`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
