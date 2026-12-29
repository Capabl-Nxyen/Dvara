import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SlotLock — Campus room register",
    short_name: "SlotLock",
    description: "Book a lecture-hall classroom from faculty approval to key return.",
    start_url: "/",
    display: "standalone",
    background_color: "#F5F6F2",
    theme_color: "#17352E",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
