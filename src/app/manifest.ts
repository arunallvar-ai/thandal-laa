import type { MetadataRoute } from "next";

// Lets agents "Add to Home screen" and open the app full-screen like a native app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Thandal Laa",
    short_name: "Thandal Laa",
    description: "Loan management and collection / கடன் மற்றும் வசூல் மேலாண்மை",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f5f6f6",
    theme_color: "#0f766e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
