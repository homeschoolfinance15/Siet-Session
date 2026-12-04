import type { MetadataRoute } from "next";

/** Installable web app (Add to Home Screen). No offline caching: notes contain student data. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Almond Tree SEIT Notes",
    short_name: "SEIT Notes",
    description: "Log SEIT sessions and sign Almond Tree NY session notes.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f8fc",
    theme_color: "#25306b",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
