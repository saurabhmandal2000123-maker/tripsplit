import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TripSplit — Collaborative Group Trip Planner",
    short_name: "TripSplit",
    description:
      "Multi-stop route planning, late-joiner-fair expense splitting, and minimal debt settlement.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#12106B",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
