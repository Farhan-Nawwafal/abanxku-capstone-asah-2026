import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { AppWorker } from "@/frontend/app-worker";
import { StartupSplash } from "@/frontend/splash-screen";
export const metadata: Metadata = {
  title: {
    default: "YONK JAYA - Stok Rapi, Bengkel Lancar",
    template: "%s | YONK JAYA",
  },
  description:
    "Sistem manajemen Bengkel Terus Jaya Motor. Stok, lokasi, kasir, ongkos montir, dan analisis dalam satu tempat.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
    shortcut: "/favicon.ico",
  },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#5b4ef5",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <head>
        <style id="startup-session-style" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try {
          if (sessionStorage.getItem("yonk-started")) {
            document.getElementById("startup-session-style").sheet.insertRule(".startup-splash {display:none!important}");
          } else {
            sessionStorage.setItem("yonk-started","1");
          }
        } catch {}`,
          }}
        />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Lewati ke konten
        </a>
        {children}
        <StartupSplash />
        <AppWorker />
      </body>
    </html>
  );
}
