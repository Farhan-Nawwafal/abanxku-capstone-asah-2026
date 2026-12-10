"use client";
import { useState } from "react";
import { Building2, LayoutTemplate, Save, Settings2 } from "lucide-react";
import {
  settingsSchema,
  settingsDefaults,
  type SettingsData,
} from "@/lib/settings-contract";
import { api } from "@/lib/client";
import { useWorkshop } from "./workshop";
import { Button, Field, FormError } from "./ui";
import { PhotoEditor } from "./photo-editor";

function settingsValue(value: SettingsData): SettingsData {
  return settingsSchema.parse(
    Object.fromEntries(
      Object.keys(settingsDefaults).map((key) => [
        key,
        value[key as keyof SettingsData],
      ]),
    ),
  );
}
export function SystemSettings() {
  const { data, user, notify, refresh } = useWorkshop();
  const [draft, setDraft] = useState<SettingsData>(() =>
    settingsValue(data.settings),
  );
  const [saved, setSaved] = useState(() => JSON.stringify(draft));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<
    Partial<Record<keyof SettingsData, string>>
  >({});
  if (user.role !== "OWNER") return null;
  const dirty = JSON.stringify(draft) !== saved;
  function change<K extends keyof SettingsData>(
    key: K,
    value: SettingsData[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    setFields((current) => ({ ...current, [key]: undefined }));
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = settingsSchema.safeParse(draft);
    if (!parsed.success) {
      setFields(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [issue.path[0], issue.message]),
        ),
      );
      setError("Periksa pengaturan yang ditandai sebelum menyimpan.");
      return;
    }
    setBusy(true);
    try {
      await api("settings", "PATCH", parsed.data);
      setDraft(parsed.data);
      setSaved(JSON.stringify(parsed.data));
      setFields({});
      await refresh();
      notify("Pengaturan sistem berhasil disimpan.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="glass settings-card system-settings">
      <div className="panel-topline">
        <div>
          <h2 className="row">
            <Settings2 size={19} /> Pengaturan sistem
          </h2>
          <p className="small muted mt-2">
            Identitas, konten, dan preferensi operasional bengkel.
          </p>
        </div>
        {dirty && <span className="badge warning">Belum disimpan</span>}
      </div>
      <PhotoEditor scope="workshop" version={data.settings.photoVersion} />
      <form className="stack" onSubmit={save} aria-busy={busy}>
        <fieldset className="settings-fieldset" disabled={busy}>
          <legend>
            <Building2 size={16} /> Identitas bengkel
          </legend>
          <div className="form-grid">
            <Field label="Nama bengkel" error={fields.name}>
              <input
                required
                minLength={2}
                maxLength={80}
                value={draft.name}
                onChange={(e) => change("name", e.target.value)}
                autoComplete="organization"
              />
            </Field>
            <Field label="Nomor telepon" error={fields.phone}>
              <input
                type="tel"
                maxLength={25}
                value={draft.phone}
                onChange={(e) => change("phone", e.target.value)}
                autoComplete="tel"
                placeholder="Nomor yang dapat dihubungi"
              />
            </Field>
            <div className="field-full">
              <Field label="Alamat bengkel" error={fields.address}>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={draft.address}
                  onChange={(e) => change("address", e.target.value)}
                  autoComplete="street-address"
                />
              </Field>
            </div>
            <div className="field-full">
              <Field label="Pesan penutup nota" error={fields.invoiceFooter}>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={draft.invoiceFooter}
                  onChange={(e) => change("invoiceFooter", e.target.value)}
                />
              </Field>
            </div>
          </div>
        </fieldset>
        <fieldset className="settings-fieldset" disabled={busy}>
          <legend>
            <LayoutTemplate size={16} /> Konten dashboard
          </legend>
          <div className="form-grid">
            <div className="field-full">
              <Field label="Judul sambutan" error={fields.heroTitle}>
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={draft.heroTitle}
                  onChange={(e) => change("heroTitle", e.target.value)}
                />
              </Field>
            </div>
            <div className="field-full">
              <Field label="Deskripsi sambutan" error={fields.heroSubtitle}>
                <textarea
                  rows={2}
                  required
                  minLength={2}
                  maxLength={180}
                  value={draft.heroSubtitle}
                  onChange={(e) => change("heroSubtitle", e.target.value)}
                />
              </Field>
            </div>
            <div className="field-full">
              <Field
                label="Pengumuman tim"
                hint="Kosongkan untuk menyembunyikan pengumuman. Semua anggota tim dapat membacanya."
                error={fields.announcement}
              >
                <textarea
                  rows={3}
                  maxLength={500}
                  value={draft.announcement}
                  onChange={(e) => change("announcement", e.target.value)}
                />
              </Field>
            </div>
          </div>
        </fieldset>
        <fieldset className="settings-fieldset" disabled={busy}>
          <legend>
            <Settings2 size={16} /> Operasional & analisis
          </legend>
          <div className="form-grid">
            <Field
              label="Waktu pengingat tutup kas (WIB)"
              hint="Pengingat membantu pemeriksaan akhir hari. Penutupan kas tetap dikonfirmasi oleh pemilik."
              error={fields.closingTime}
            >
              <input
                required
                type="time"
                value={draft.closingTime}
                onChange={(e) => change("closingTime", e.target.value)}
              />
            </Field>
            <Field
              label="Alamat dashboard Streamlit"
              hint="URL HTTPS dashboard tim. Kosongkan sampai dashboard tersedia; akses dashboard mengikuti kebijakan server Streamlit."
              error={fields.streamlitUrl}
            >
              <input
                type="url"
                maxLength={500}
                value={draft.streamlitUrl}
                onChange={(e) => change("streamlitUrl", e.target.value)}
                placeholder="https://dashboard.example.com"
                autoComplete="off"
              />
            </Field>
          </div>
        </fieldset>
        <FormError error={error} />
        <div className="settings-actions">
          <p className="small muted" role="status">
            {dirty
              ? "Perubahan belum diterapkan ke aplikasi."
              : "Pengaturan sesuai data tersimpan."}
          </p>
          <div className="button-row">
            <Button
              type="button"
              disabled={busy || !dirty}
              onClick={() => {
                const current = settingsValue(data.settings);
                setDraft(current);
                setSaved(JSON.stringify(current));
                setFields({});
                setError("");
              }}
            >
              Batalkan perubahan
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!dirty}
              busy={busy}
            >
              <Save size={16} /> Simpan pengaturan
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
