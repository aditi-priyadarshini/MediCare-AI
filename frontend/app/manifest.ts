import type { MetadataRoute } from "next";

export const dynamic = "force-static"; // also part of the packed Android pages

/** Lets a phone put the website on its home screen with our icon and colours. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MediCare AI",
    short_name: "MediCare AI",
    description: "Medicines, reminders and health records in one private place.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f8f7f3",
    theme_color: "#123b43",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { src: "/icon-512.png", type: "image/png", sizes: "512x512" },
      { src: "/icon-512-maskable.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  };
}
