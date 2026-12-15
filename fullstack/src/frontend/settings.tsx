"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  UserRound,
  Save,
  BookOpen,
  ArrowRight,
} from "lucide-react";
import { useWorkshop } from "./workshop";
import { Button, Field, Badge, FormError, Empty, Pagination } from "./ui";
import { api } from "@/lib/client";
import { dateLabel, timeLabel, localDate } from "@/lib/format";
import type { User } from "@/lib/types";
import {
  TeamAccountDialog,
  TeamAccessDialog,
  type TeamDialog,
} from "./team-account-dialog";
import { SystemSettings } from "./system-settings";
import { SystemHealth } from "./system-health";
import { AccountSessions } from "./account-sessions";
import { PhotoEditor } from "./photo-editor";
const actions: Record<string, string> = {
  END_OTHER_SESSIONS: "Mengakhiri sesi lain", MOVE_PRODUCT: "Memindahkan barang",
  CREATE_PRODUCT: "Menambah barang", UPDATE_PRODUCT: "Mengubah barang",
  ARCHIVE_PRODUCT: "Mengarsipkan barang", RECEIVE_STOCK: "Menerima stok",
  ADJUST_STOCK: "Menyesuaikan stok", CREATE_SALE: "Membuat nota",
  PAY_SALE: "Melunasi nota", SERVICE_PROGRESS: "Mengubah status servis",
  VOID_DRAFT: "Membatalkan nota", CREATE_MECHANIC: "Menambah montir",
  PAY_WAGE: "Membayar ongkos kerja", UPDATE_MECHANIC: "Mengubah montir",
  DELETE_MECHANIC: "Menghapus montir", CREATE_CASH: "Mencatat kas",
  CLOSE_CASH: "Menutup kas", UPDATE_PHOTO: "Mengubah foto",
  UPDATE_SETTINGS: "Mengubah pengaturan", CREATE_USER: "Menambah akun",
  UPDATE_USER: "Mengubah akun", DELETE_USER: "Menghapus akun",
};
export function Settings() {
  const router = useRouter();
  const { user, data, notify } = useWorkshop();
  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<
    Array<{
      id: string;
      action: string;
      detail: string;
      createdAt: string;
      user: { name: string };
    }>
  >([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [teamQuery, setTeamQuery] = useState("");
  const [teamStatus, setTeamStatus] = useState("all");
  const [teamRole, setTeamRole] = useState("all");
  const [dialog, setDialog] = useState<
    TeamDialog | { kind: "access"; account: User } | null
  >(null);
  const unlinked = data.mechanics.filter(
    (m) => !users.some((account) => account.mechanicId === m.id),
  );
  const profiles = unlinked.filter(
    (m) =>
      (teamRole === "all" || teamRole === "MECHANIC") &&
      (teamStatus === "all" || teamStatus === "NO_ACCOUNT") &&
      m.name
        .toLocaleLowerCase("id")
        .includes(teamQuery.trim().toLocaleLowerCase("id")),
  );
  const [auditPage, setAuditPage] = useState(1);
  const [term, setTerm] = useState("");
  const [action, setAction] = useState("");
  const [day, setDay] = useState("");
  const filteredLogs = logs.filter((l) =>
    (!action || action === l.action) &&
    (!day || localDate(new Date(l.createdAt)) === day) &&
    [l.user.name, l.detail, l.action, actions[l.action]].join(" ")
      .toLowerCase().includes(term.trim().toLowerCase()));
  const auditPages = Math.max(1, Math.ceil(filteredLogs.length / 10));
  const currentAuditPage = Math.min(auditPage, auditPages);
  const [teamLoading, setTeamLoading] = useState(user.role === "OWNER");
  const visibleUsers = users.filter(
    (account) =>
      (teamRole === "all" || account.role === teamRole) &&
      (teamStatus === "all" || account.status === teamStatus) &&
      `${account.name} ${account.email} ${data.mechanics.find((m) => m.id === account.mechanicId)?.name ?? ""}`
        .toLowerCase()
        .includes(teamQuery.trim().toLowerCase()),
  );
  useEffect(() => {
    let active = true;
    if (user.role === "OWNER")
      Promise.all([api<User[]>("users"), api<typeof logs>("audit")])
        .then(([u, l]) => {
          if (active) {
            setUsers(u);
            setLogs(l);
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setTeamLoading(false);
        });
    return () => {
      active = false;
    };
  }, [user.role, version]);
  function accountSaved() {
    setDialog(null);
    setVersion((v) => v + 1);
    notify("Perubahan akun tim tersimpan.");
  }
  return (
    <>
      <FormError error={error} />
      {user.role === "OWNER" && <SystemSettings />}
      {user.role === "OWNER" && <SystemHealth />}
      <div className="settings-grid">
        <section className="glass settings-card profile-settings">
          <h2 className="row">
            <UserRound size={19} />
            Profil & keamanan
          </h2>
          <PhotoEditor scope="profile" version={user.photoVersion} />
          <form
            className="profile-fields"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const body = Object.fromEntries(form);
              if (!body.password) delete body.password;
              setBusy(true);
              setError("");
              try {
                const result = await api<{ loginAgain: boolean }>(
                  "profile",
                  "PATCH",
                  body,
                );
                if (result.loginAgain) {
                  router.replace("/login");
                  router.refresh();
                } else {
                  notify("Nama profil berhasil diperbarui.");
                  location.reload();
                }
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Nama lengkap">
              <input
                name="name"
                required
                maxLength={80}
                defaultValue={user.name}
              />
            </Field>
            <Field label="Email akun">
              <input value={user.email} type="email" readOnly />
            </Field>
            <Field label="Kata sandi saat ini">
              <input
                name="currentPassword"
                required
                type="password"
                autoComplete="current-password"
              />
            </Field>
            <Field
              label="Kata sandi baru (opsional)"
              hint="Minimal 15 karakter. Semua sesi akan diakhiri setelah kata sandi berubah."
            >
              <input
                name="password"
                type="password"
                minLength={15}
                maxLength={128}
                autoComplete="new-password"
                placeholder="Kosongkan jika tidak mengubah"
              />
            </Field>
            <Button variant="primary" type="submit" busy={busy}>
              <Save size={16} />
              Simpan profil
            </Button>
          </form>
          <AccountSessions />
        </section>
        {user.role === "OWNER" && (
          <section id="tim" className="glass settings-card">
            <h2 className="row">
              <ShieldCheck size={19} />
              Akses tim bengkel
            </h2>

            <p className="small muted mb-4">
              Kasir memerlukan akun pribadi untuk mencatat transaksi. Profil
              montir cukup untuk mencatat pekerjaan dan ongkos. Hubungkan akun
              jika montir perlu masuk dan melihat pekerjaannya sendiri.
            </p>
            <Button
              variant="primary"
              disabled={teamLoading}
              onClick={() => setDialog({ kind: "create" })}
            >
              Tambah akun tim
            </Button>
            <div className="team-filters mt-4">
              <Field label="Cari anggota tim">
                <input
                  type="search"
                  maxLength={120}
                  value={teamQuery}
                  placeholder="Nama atau email"
                  onChange={(e) => setTeamQuery(e.target.value)}
                />
              </Field>
              <Field label="Filter peran">
                <select
                  value={teamRole}
                  onChange={(e) => setTeamRole(e.target.value)}
                >
                  <option value="all">Semua peran</option>
                  <option value="CASHIER">Kasir</option>
                  <option value="MECHANIC">Montir</option>
                  <option value="OWNER">Pemilik</option>
                </select>
              </Field>
              <Field label="Status akun">
                <select
                  value={teamStatus}
                  onChange={(e) => setTeamStatus(e.target.value)}
                >
                  <option value="all">Semua status</option>
                  <option value="PENDING">Menunggu persetujuan</option>
                  <option value="ACTIVE">Aktif</option>
                  <option value="DISABLED">Nonaktif</option>
                  <option value="NO_ACCOUNT">Belum memiliki akun</option>
                </select>
              </Field>
            </div>
            <p className="small muted" role="status">
              {teamLoading
                ? "Memuat anggota tim…"
                : `${visibleUsers.length + profiles.length} dari ${users.length + unlinked.length} anggota`}
            </p>
            {!teamLoading && !visibleUsers.length && !profiles.length && (
              <Empty
                title="Anggota tidak ditemukan"
                text="Ubah pencarian atau status untuk melihat anggota lainnya."
              />
            )}
            <div className="team-directory">
              {visibleUsers.map((u) => (
                <div className="user-card" key={u.id}>
                  <div>
                    <strong>{u.name}</strong>
                    <small>{u.email}</small>
                    <div className="row mt-2">
                      <Badge
                        tone={
                          u.status === "ACTIVE"
                            ? "success"
                            : u.status === "PENDING"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {u.status === "ACTIVE"
                          ? "Aktif"
                          : u.status === "PENDING"
                            ? "Menunggu"
                            : "Nonaktif"}
                      </Badge>
                      <span className="small muted">
                        {u.role === "OWNER"
                          ? "Pemilik"
                          : u.role === "CASHIER"
                            ? "Kasir"
                            : "Montir"}
                      </span>
                    </div>
                  </div>
                  {u.role !== "OWNER" && (
                    <Button
                      aria-label={`Kelola akun ${u.name}`}
                      onClick={() => setDialog({ kind: "access", account: u })}
                    >
                      Kelola akun
                    </Button>
                  )}
                </div>
              ))}
              {!teamLoading &&
                profiles.map((m) => (
                  <div className="user-card" key={m.id}>
                    <div>
                      <strong>{m.name}</strong>
                      <small>
                        Montir {m.active ? "aktif" : "nonaktif"} - Belum
                        memiliki akun
                      </small>
                    </div>
                    {m.active && (
                      <Button
                        onClick={() =>
                          setDialog({ kind: "create", mechanic: m })
                        }
                      >
                        Buat akun montir
                      </Button>
                    )}
                  </div>
                ))}
            </div>
            {dialog?.kind === "access" ? (
              <TeamAccessDialog
                account={dialog.account}
                available={data.mechanics.filter(
                  (m) =>
                    m.id === dialog.account.mechanicId ||
                    (m.active &&
                      unlinked.some((profile) => profile.id === m.id)),
                )}
                close={() => setDialog(null)}
                select={setDialog}
                saved={accountSaved}
              />
            ) : dialog ? (
              <TeamAccountDialog
                dialog={dialog}
                available={unlinked.filter((m) => m.active)}
                close={() => setDialog(null)}
                saved={accountSaved}
              />
            ) : null}
            <div className="divider" />
            <h3 className="mb-3">Tentang aplikasi</h3>
            <p className="small muted leading-7">
              YONK JAYA · Tim AbanXku
              <br />
              Bengkel Terus Jaya Motor, Bandung
              <br />
              MVP capstone Asah 2026 · A26-CS049
            </p>
            <Link href="/panduan" className="text-link small mt-4">
              <BookOpen size={14} />
              Buka panduan penggunaan
            </Link>
          </section>
        )}
      </div>
      {user.role === "OWNER" && (
        <section className="glass table-card">
          <div className="panel-topline">
            <h2>Jejak aktivitas</h2>
            <span className="small muted">100 tindakan terakhir</span>
          </div>
          <div className="workspace-audit">
            <input type="search" aria-label="Cari aktivitas" placeholder="Pengguna atau keterangan"
              value={term} onChange={(e) => { setTerm(e.target.value); setAuditPage(1); }} />
            <select aria-label="Jenis tindakan" value={action} onChange={(e) => {
              setAction(e.target.value); setAuditPage(1);
            }}>
              <option value="">Semua tindakan</option>
              {[...new Set(logs.map((l) => l.action))].sort().map((key) => (
                <option value={key} key={key}>{actions[key] ?? key}</option>
              ))}
            </select>
            <input type="date" aria-label="Tanggal aktivitas" max={data.today} value={day}
              onChange={(e) => { setDay(e.target.value); setAuditPage(1); }} />
            <button className="button secondary" onClick={() => {
              setTerm(""); setAction(""); setDay(""); setAuditPage(1);
            }}>Atur ulang</button>
          </div>
          <div
            className="table-wrapper"
            tabIndex={0}
            aria-label="Tabel dapat digeser horizontal"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Pengguna</th>
                  <th>Tindakan</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs
                  .slice((currentAuditPage - 1) * 10, currentAuditPage * 10)
                  .map((l) => (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap">
                        {dateLabel(l.createdAt)} · {timeLabel(l.createdAt)}
                      </td>
                      <td>{l.user.name}</td>
                      <td title={l.action}>{actions[l.action] ?? l.action}</td>
                      <td>{l.detail}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!!logs.length && !filteredLogs.length && <p role="status" className="small muted">Tidak ada aktivitas yang cocok. Ubah filter atau atur ulang pencarian.</p>}
            {!logs.length && (
              <Empty
                title="Belum ada jejak aktivitas"
                text="Perubahan barang, nota, kas, dan akun akan tercatat di sini."
              />
            )}
          </div>
          {auditPages > 1 && (
            <Pagination
              page={currentAuditPage}
              pages={auditPages}
              count={filteredLogs.length}
              onChange={setAuditPage}
            />
          )}
        </section>
      )}
    </>
  );
}
export function Guide() {
  const { user } = useWorkshop();
  if (user.role !== "OWNER") {
    const cards = [
      [
        "stock",
        "Cari sparepart",
        "Cari nama atau kode barang untuk memeriksa jumlah yang tersedia dan lokasi rak.",
        "/stok",
      ],
      ...(user.role === "MECHANIC"
        ? [
            [
              "work",
              "Kerjakan tugas servis",
              "Buka tugas yang ditugaskan kepada Anda. Tandai mulai, tunda, hampir selesai, atau selesai agar kasir mengetahui progresnya.",
              "/montir#pekerjaan",
            ],
            [
              "pay",
              "Periksa ongkos saya",
              "Pilih periode untuk melihat ongkos, penyesuaian minimum, dan pembayaran Anda.",
              "/montir#ongkos",
            ],
          ]
        : [
            [
              "invoice",
              "Layani pelanggan",
              "Tambahkan barang atau jasa pada nota. Untuk servis, pilih montir lalu kirim pekerjaan dari draf.",
              "/kasir?buat=1",
            ],
            [
              "team",
              "Pantau antrean servis",
              "Periksa ketersediaan montir dan status pekerjaan sebelum menerima pembayaran pelanggan.",
              "/montir",
            ],
            [
              "cash",
              "Catat dan periksa kas",
              "Lunasi nota setelah servis selesai. Di Kas saya, periksa transaksi yang Anda catat dan tambahkan mutasi manual bila diperlukan.",
              "/keuangan",
            ],
          ]),
    ];
    return (
      <section className="guide-grid role-guide">
        {cards.map(([id, title, text, href]) => (
          <article className="glass guide-card" key={id}>
            <h3>{title}</h3>
            <p>{text}</p>
            <Link className="text-link small mt-4" href={href}>
              Buka modul <ArrowRight size={14} />
            </Link>
          </article>
        ))}
      </section>
    );
  }
  return (
    <>
      <div className="guide-grid">
        {[
          [
            "01",
            "Temukan sparepart",
            "Buka Stok & Lokasi. Cari nama atau kode barang, lalu pilih hasil untuk melihat stok dan posisi rak. Peta rak membantu mengenali label lokasi.",
            "/stok",
          ],
          [
            "02",
            "Catat barang masuk",
            "Pilih barang lalu tekan Barang masuk. Masukkan jumlah, harga beli, dan supplier. Stok serta biaya pembelian akan tercatat bersama.",
            "/stok",
          ],
          [
            "03",
            "Buat nota pelanggan",
            "Buka Kasir & Nota, pilih Buat nota baru. Tambahkan sparepart dan jasa, pilih montir, lalu isi nama pelanggan. Draf belum mengurangi stok.",
            "/kasir?buat=1",
          ],
          [
            "04",
            "Selesaikan pembayaran",
            "Pilih metode pembayaran, masukkan uang diterima, dan periksa kembalian. Setelah disimpan, stok berkurang dan pemasukan masuk buku kas. Nota dapat dicetak.",
            "/kasir",
          ],
          [
            "05",
            "Rekap ongkos & kas",
            "Pemilik memilih siklus ongkos harian, mingguan, atau bulanan sesuai kesepakatan montir. Periksa pekerjaan dan periode yang belum dibayar sebelum konfirmasi. Tutup kas setelah semua transaksi selesai.",
            "/montir",
          ],
          [
            "06",
            "Baca hasil analisis",
            "Pilih sumber sintetis tim DS atau operasional aplikasi. Tentukan tanggal, kategori, dan status. Baca catatan sumber agar data historis tidak dianggap data nyata bengkel.",
            "/analisis",
          ],
        ].map(([n, title, text, href]) => (
          <article key={n} className="glass guide-card">
            <span className="number-chip">{n}</span>
            <h3>{title}</h3>
            <p>{text}</p>
            <Link className="text-link small mt-4" href={href}>
              Buka modul <ArrowRight size={14} />
            </Link>
          </article>
        ))}
      </div>
      <section className="glass settings-card">
        <h2>Hal yang perlu diketahui</h2>
        <div className="stack small muted leading-7">
          <p>
            Setiap akun baru menunggu persetujuan admin. Pemilik dapat
            mengaktifkan akun melalui Pengaturan. Kata sandi tidak ditampilkan
            di halaman atau repositori.
          </p>
          <p>
            QRIS dan transfer adalah pencatatan metode pembayaran. Periksa dana
            masuk di kanal pembayaran yang digunakan sebelum mengonfirmasi nota.
          </p>
          <p>
            Saldo kas bersih berbeda dari laba. Profit kotor pada analisis
            adalah pendapatan setelah diskon dikurangi harga pokok barang,
            sebelum ongkos montir dan beban operasional.
          </p>
          <p>
            Rekomendasi stok memakai aturan batas minimum. Asisten menampilkan
            ringkasan aturan apabila model tim AI belum tersedia. Hasil
            tersebut diberi label dan tidak diklaim sebagai model yang sudah
            dievaluasi.
          </p>
          <p>
            Aplikasi memerlukan koneksi ke server dan PostgreSQL. Mode offline
            dengan sinkronisasi otomatis belum termasuk scope MVP.
          </p>
        </div>
      </section>
    </>
  );
}
