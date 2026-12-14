import { db } from "./db";
import { transaction } from "./services";

import {
  settingsDefaults,
  settingsSchema,
  type SettingsData,
} from "../lib/settings-contract";

export async function getSettings(): Promise<SettingsData> {
  const stored = await db.workshopSettings.findUnique({
    where: { id: "workshop" },
    omit: { photoData: true },
  });
  return stored
    ? settingsSchema.parse(
        Object.fromEntries(
          Object.keys(settingsDefaults).map((k) => [
            k,
            stored[k as keyof typeof stored] ??
              settingsDefaults[k as keyof SettingsData],
          ]),
        ),
      )
    : settingsDefaults;
}

export async function saveSettings(input: unknown, userId: string) {
  const data = settingsSchema.parse(input);
  return transaction(async (tx) => {
    const stored = {
      ...data,
      streamlitUrl:
        data.streamlitUrl === settingsDefaults.streamlitUrl
          ? null
          : data.streamlitUrl,
    };
    // An empty form is ambiguous when no deployment origin has been configured.
    // Keep an inherited URL null, but allow the owner to clear a saved custom URL.
    if (!settingsDefaults.streamlitUrl && !data.streamlitUrl) {
      const existing = await tx.workshopSettings.findUnique({
        where: { id: "workshop" },
        select: { streamlitUrl: true },
      });
      stored.streamlitUrl = existing?.streamlitUrl == null ? null : "";
    }
    const result = await tx.workshopSettings.upsert({
      where: { id: "workshop" },
      create: { id: "workshop", ...stored },
      update: stored,
      omit: { photoData: true },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: "UPDATE_SETTINGS",
        entity: "workshop",
        detail: "Identitas, konten, dan konfigurasi bengkel diperbarui",
      },
    });
    return {
      ...result,
      streamlitUrl: result.streamlitUrl ?? settingsDefaults.streamlitUrl,
    };
  });
}
