import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Family Cash Flow",
    short_name: "Cash Flow",
    description: "A fast, mobile-first cash flow dashboard for safe spending.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f1ea",
    theme_color: "#0f766e",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/apple-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
