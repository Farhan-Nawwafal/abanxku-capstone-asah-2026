import { z } from "zod";
import { isDevelopmentDashboard, streamlitOrigin } from "./streamlit";
export const settingsDefaults = {
  name: "Terus Jaya Motor",
  address: "",
  phone: "",
  heroTitle: "Bengkel dalam kendali.",
  heroSubtitle: "Pantau aktivitas, stok, dan transaksi bengkel Anda hari ini.",
  announcement: "",
  invoiceFooter: "Terima kasih telah mempercayakan kendaraan Anda kepada kami.",
  closingTime: "17:00",
  streamlitUrl: streamlitOrigin ? `${streamlitOrigin}/` : "",
};
export const settingsSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    address: z.string().trim().max(300),
    phone: z
      .string()
      .trim()
      .max(25)
      .regex(/^[+0-9 ()-]*$/),
    heroTitle: z.string().trim().min(2).max(80),
    heroSubtitle: z.string().trim().min(2).max(180),
    announcement: z.string().trim().max(500),
    invoiceFooter: z.string().trim().max(300),
    closingTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    streamlitUrl: z
      .string()
      .trim()
      .max(500)
      .refine((value) => {
        if (!value) return true;
        try {
          const u = new URL(value);
          return (
            (u.protocol === "https:" || isDevelopmentDashboard(u)) &&
            !u.username &&
            !u.password &&
            !u.hash
          );
        } catch {
          return false;
        }
      }, "Gunakan URL HTTPS dashboard tanpa kredensial."),
  })
  .strict();
export type SettingsData = z.infer<typeof settingsSchema>;
