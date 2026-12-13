"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import type { Mechanic, User } from "@/lib/types";
import { Button, Field, FormError, Modal } from "./ui";

export type TeamDialog =
  | { kind: "create"; mechanic?: Mechanic }
  | { kind: "edit" | "delete"; account: User };

export function TeamAccessDialog({
  account,
  available,
  close,
  select,
  saved,
}: {
  account: User;
  available: Mechanic[];
  close: () => void;
  select: (dialog: TeamDialog) => void;
  saved: () => void;
}) {
  const [role, setRole] = useState(account.role);
  const [mechanicId, setMechanicId] = useState(account.mechanicId ?? "");
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = account.status === "ACTIVE";
  const changed =
    role !== account.role || mechanicId !== (account.mechanicId ?? "");
  const action = active
    ? "Simpan akses akun"
    : account.status === "PENDING"
      ? "Setujui akun"
      : "Aktifkan kembali";

  async function save(disable: boolean) {
    setBusy(true);
    setError("");
    try {
      await api(`users/${account.id}`, "PATCH", {
        role: disable ? account.role : role,
        mechanicId: disable
          ? account.mechanicId
          : role === "MECHANIC"
            ? mechanicId
            : null,
        status: disable ? "DISABLED" : "ACTIVE",
      });
      saved();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={confirmDisable ? "Nonaktifkan akun" : "Kelola akun tim"}
      description={account.name + " · " + account.email}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {confirmDisable ? (
        <div className="stack">
          <p>
            Akses ke aplikasi dan semua sesi masuk anggota ini akan berakhir.
            Riwayat pekerjaannya tetap tersimpan.
          </p>
          <FormError error={error} />
          <div className="modal-footer">
            <Button
              disabled={busy}
              onClick={() => {
                setError("");
                setConfirmDisable(false);
              }}
            >
              Pertahankan akses
            </Button>
            <Button variant="danger" busy={busy} onClick={() => save(true)}>
              Ya, nonaktifkan
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void save(false);
          }}
        >
          <Field
            label={`Peran ${account.name}`}
            hint="Setelah akses berubah, pengguna perlu masuk kembali."
          >
            <select
              value={role}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value as "CASHIER" | "MECHANIC";
                setRole(next);
                setMechanicId(
                  next === "MECHANIC" ? (account.mechanicId ?? "") : "",
                );
              }}
            >
              <option value="CASHIER">Kasir</option>
              <option value="MECHANIC">Montir</option>
            </select>
          </Field>
          {role === "MECHANIC" && (
            <Field
              label={`Profil montir untuk ${account.name}`}
              hint="Akun ini akan melihat pekerjaan dan ongkos profil yang dipilih."
            >
              <select
                value={mechanicId}
                disabled={busy}
                required
                onChange={(e) => setMechanicId(e.target.value)}
              >
                <option value="">Pilih profil montir</option>
                {available.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.active}>
                    {m.name}
                    {!m.active ? " (nonaktif)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="team-account-actions">
            <Button
              type="button"
              disabled={busy}
              onClick={() => select({ kind: "edit", account })}
            >
              Ubah identitas
            </Button>
            {active && (
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setConfirmDisable(true);
                }}
              >
                Nonaktifkan akun
              </Button>
            )}
            <Button
              type="button"
              disabled={busy}
              onClick={() => select({ kind: "delete", account })}
            >
              Hapus akun
            </Button>
          </div>
          <FormError error={error} />
          <div className="modal-footer">
            <Button type="button" disabled={busy} onClick={close}>
              Batal
            </Button>
            <Button
              type="submit"
              busy={busy}
              variant="primary"
              disabled={
                (active && !changed) ||
                (role === "MECHANIC" &&
                  !available.some((m) => m.id === mechanicId && m.active))
              }
            >
              {action}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function TeamAccountDialog({
  dialog,
  available,
  close,
  saved,
}: {
  dialog: TeamDialog;
  available: Mechanic[];
  close: () => void;
  saved: () => void;
}) {
  const account = dialog.kind === "create" ? undefined : dialog.account;
  const mechanic = dialog.kind === "create" ? dialog.mechanic : undefined;
  const [role, setRole] = useState(mechanic ? "MECHANIC" : "CASHIER");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const deleting = dialog.kind === "delete";
  return (
    <Modal
      title={
        deleting
          ? "Hapus akun tim"
          : account
            ? "Ubah identitas akun"
            : "Tambah akun tim"
      }
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          setBusy(true);
          setError("");
          try {
            if (dialog.kind === "create")
              await api("users", "POST", { ...fields, role });
            else if (deleting)
              await api("users/" + dialog.account.id, "DELETE");
            else
              await api("users/" + dialog.account.id, "PATCH", {
                ...fields,
                role: dialog.account.role,
                status: dialog.account.status,
                mechanicId: dialog.account.mechanicId,
              });
            saved();
          } catch (failure) {
            setError((failure as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {deleting ? (
          <p>
            Akun {account?.name} akan dihapus dan aksesnya berakhir. Akun dengan
            riwayat transaksi dapat dinonaktifkan melalui daftar tim.
          </p>
        ) : (
          <>
            <Field label="Nama anggota">
              <input
                name="name"
                autoComplete="off"
                minLength={2}
                maxLength={80}
                required
                defaultValue={account?.name ?? mechanic?.name}
              />
            </Field>
            <Field label="Email anggota">
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="off"
                defaultValue={account?.email}
              />
            </Field>
            {!account && (
              <>
                <Field label="Peran akun baru">
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="CASHIER">Kasir</option>
                    <option value="MECHANIC">Montir</option>
                  </select>
                </Field>
                {role === "MECHANIC" && (
                  <Field
                    label="Profil kerja montir"
                    hint="Pilih profil yang mencatat pekerjaan dan ongkos anggota ini."
                  >
                    <select
                      required
                      name="mechanicId"
                      defaultValue={mechanic?.id ?? ""}
                    >
                      <option value="">Pilih profil aktif</option>
                      {available.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <Field
                  label="Kata sandi awal"
                  hint="Gunakan frasa sandi unik minimal 15 karakter. Anggota dapat menggantinya setelah masuk."
                >
                  <input
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    required
                    minLength={15}
                    maxLength={128}
                  />
                </Field>
              </>
            )}
          </>
        )}
        <FormError error={error} />
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={close}>
            Batal
          </Button>
          <Button
            type="submit"
            busy={busy}
            variant={deleting ? "danger" : "primary"}
          >
            {deleting
              ? "Ya, hapus akun"
              : account
                ? "Simpan identitas"
                : "Buat akun aktif"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
