"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { dateLabel, timeLabel } from "@/lib/format";
import { Button, Field, FormError } from "./ui";
import { useWorkshop } from "./workshop";
import { useQuery } from "./use-query";

export function AccountSessions() {
  const { notify } = useWorkshop();
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const info = useQuery<{ others: number; expiresAt: string }>(
    open ? "session/others" : null,
    version,
  );
  return (
    <details
      className="account-sessions"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        setError("");
      }}
    >
      <summary>Sesi masuk akun saya</summary>
      {open && (
        <div className="grid gap-3">
          {info.loading && <p role="status">Memeriksa sesi…</p>}
          <FormError error={error || info.error || ""} />
          {info.data && (
            <>
              <p>
                Sesi ini berlaku hingga {dateLabel(info.data.expiresAt)} pukul{" "}
                {timeLabel(info.data.expiresAt)} WIB.
                {info.data.others === 0
                  ? " Hanya sesi ini yang aktif."
                  : " Ada " +
                    info.data.others +
                    " sesi lain. Jika Anda mengakhirinya, sesi ini tetap aktif."}
              </p>
              {info.data.others > 0 && (
                <form
                  className="grid gap-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (busy) return;
                    const form = event.currentTarget;
                    const password = new FormData(form).get("password");
                    setBusy(true);
                    setError("");
                    form.reset();
                    try {
                      const result = await api<{ ended: number }>(
                        "session/others",
                        "POST",
                        { password },
                      );
                      notify(
                        result.ended
                          ? result.ended + " sesi lain diakhiri."
                          : "Hanya sesi ini yang aktif.",
                      );
                      setVersion((v) => v + 1);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Field label="Konfirmasi dengan kata sandi saat ini">
                    <input
                      type="password"
                      name="password"
                      required
                      maxLength={128}
                      disabled={busy}
                      autoComplete="current-password"
                    />
                  </Field>
                  <Button type="submit" busy={busy}>
                    Akhiri semua sesi lain
                  </Button>
                </form>
              )}
            </>
          )}
          <button
            type="button"
            className="justify-self-start underline"
            disabled={busy || info.loading}
            onClick={() => {
              setError("");
              setVersion((v) => v + 1);
            }}
          >
            Periksa lagi
          </button>
        </div>
      )}
    </details>
  );
}
