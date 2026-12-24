import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ringside",
    short_name: "Ringside",
    description: "A personal analytics companion for your ring data.",
    start_url: "/",
    display: "standalone",
    background_color: "#f1f3f7",
    theme_color: "#f1f3f7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
