"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus } from "lucide-react";
import { api, apiPath } from "@/lib/client";
import { Button, FormError } from "./ui";
import { useWorkshop } from "./workshop";

const accepted = ".jpg,.jpeg,.png,.webp,.svg,.gif,.avif,.bmp,.ico";

async function preparePhoto(file: File) {
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Ukuran foto maksimal 5 MB.");
  if (!accepted.split(",").some((ext) => file.name.toLowerCase().endsWith(ext)))
    throw new Error("Pilih berkas gambar yang didukung.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error();
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      192,
      192,
    );
    const encoded = canvas.toDataURL("image/webp", 0.8);
    if (!encoded.startsWith("data:image/webp;") || encoded.length > 62000)
      throw new Error();
    return encoded;
  } catch {
    throw new Error("Gambar tidak dapat dibaca. Coba gambar lain.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoEditor({
  scope,
  version = 0,
}: {
  scope: "profile" | "workshop";
  version?: number;
}) {
  const { refresh, notify } = useWorkshop();
  const router = useRouter();
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label =
    scope === "profile" ? "Foto profil saya" : "Foto profil bengkel";
  const src = preview || (version ? apiPath(`photos/${scope}?v=${version}`) : "");
  async function save(image: string | null) {
    setBusy(true);
    setError("");
    try {
      await api(`photos/${scope}`, "PATCH", { image });
      router.refresh();
      setPreview("");
      notify(image ? "Foto berhasil disimpan." : "Foto berhasil dihapus.");
      try {
        await refresh();
      } catch {
        setError(
          "Perubahan foto sudah tersimpan. Muat ulang halaman untuk memperbarui tampilan.",
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="photo-editor" role="group" aria-label={label}>
      <span className="avatar large" aria-hidden="true">
        {src ? <img src={src} alt="" /> : <ImagePlus size={22} />}
      </span>
      <div>
        <label className="field">
          <span>{label}</span>
          <input
            type="file"
            accept={accepted}
            disabled={busy}
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              setBusy(true);
              setError("");
              try {
                setPreview(await preparePhoto(file));
              } catch (err) {
                setPreview("");
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        <small>
          JPG, PNG, WebP, SVG, GIF, AVIF, BMP atau ICO. Maksimal 5 MB.
        </small>
        <div className="row flex-wrap">
          {preview && (
            <Button type="button" disabled={busy} onClick={() => save(preview)}>
              Simpan foto
            </Button>
          )}
          {preview && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => setPreview("")}
            >
              Batalkan
            </Button>
          )}
          {!preview && version > 0 && (
            <Button type="button" disabled={busy} onClick={() => save(null)}>
              Hapus foto
            </Button>
          )}
        </div>
        <FormError error={error} />
      </div>
    </div>
  );
}
