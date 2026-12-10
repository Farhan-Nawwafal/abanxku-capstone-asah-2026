import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "YONK JAYA - Bengkel Terus Jaya Motor",
    short_name: "YONK JAYA",
    description: "Stok Rapi, Bengkel Lancar",
    start_url: "/dashboard",
    id: "/",
    scope: "/",
    display: "standalone",
    background_color: "#eef0fb",
    theme_color: "#5b4ef5",
    lang: "id",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
