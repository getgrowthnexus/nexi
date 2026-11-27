import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nexi",
    short_name: "Nexi",
    description: "Your agents, clients and approvals in one place.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf9e4",
    theme_color: "#faf9e4",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
