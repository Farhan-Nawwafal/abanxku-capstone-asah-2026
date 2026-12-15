"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowLeft,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ShieldCheck,
  UserRound,
  Wrench,
  CheckCircle2,
} from "lucide-react";
import { api } from "@/lib/client";
import { announceSessionChange } from "@/lib/workspace-actor";
import { Button, Field, FormError, Success } from "./ui";
type AuthMode = "login" | "register" | "forgot" | "reset";
const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

function readSecurity(fields: FormData) {
  return {
    password: String(fields.get("password") ?? ""),
    confirm: String(fields.get("confirm") ?? ""),
    terms: fields.has("terms"),
  };
}

export function AuthScreen({
  mode,
  token = "",
}: {
  mode: AuthMode;
  token?: string;
}) {
  const router = useRouter();
  const ready = useSyncExternalStore(
    subscribeToHydration,
    clientReady,
    serverReady,
  );
  const [step, setStep] = useState(1);
  const [identity, setIdentity] = useState({ name: "", email: "" });
  const [role, setRole] = useState("CASHIER");
  const [securityDraft, setSecurityDraft] = useState({
    password: "",
    confirm: "",
    terms: false,
  });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") ?? "");
    const { password, confirm, terms } = readSecurity(fields);
    setError("");
    if (mode === "register" && step === 1) {
      setIdentity({ name: String(fields.get("name") ?? ""), email });
      setStep(2);
      return;
    }
    if ((mode === "register" || mode === "reset") && password !== confirm) {
      setError("Konfirmasi kata sandi belum sama.");
      return;
    }
    if (mode === "register" && !terms) {
      setError("Setujui penggunaan akun untuk operasional bengkel.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        const { actor } = await api<{ actor: string }>("auth/login", "POST", {
          email,
          password,
          remember: fields.has("remember"),
        });
        if (actor) announceSessionChange(actor);
        router.replace("/dashboard");
        router.refresh();
      } else {
        if (mode === "register") {
          await api("auth/register", "POST", { ...identity, password, role });
          setSecurityDraft({ password: "", confirm: "", terms: false });
        } else if (mode === "reset") {
          await api("auth/reset", "POST", { token, password });
        } else {
          await api("auth/forgot", "POST", { email });
          setIdentity({ name: "", email });
        }
        setSuccess(true);
        if (mode === "forgot") {
          setCooldown(true);
          setTimeout(() => setCooldown(false), 60000);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title =
    mode === "login"
      ? "Selamat Datang Kembali"
      : mode === "register"
        ? "Daftar Akun Bengkel"
        : mode === "forgot"
          ? "Lupa Kata Sandi?"
          : "Buat Kata Sandi Baru";
  return (
    <main id="main-content" className="auth-layout">
      <aside className="auth-art-panel">
        <Link href="/login" className="brand">
          <img src="/icon.svg" alt="" className="brand-mark" />
          <span>
            <strong>YONK JAYA</strong>
            <small>TERUS JAYA MOTOR</small>
          </span>
        </Link>
        <img
          src="/hero-dashboard.png"
          alt="Ilustrasi bengkel ungu dengan helm, sparepart, dan penanda lokasi rak"
          width={500}
          height={500}
          className="auth-art"
        />
        <div className="auth-art-copy">
          <span className="eyebrow">RUANG KERJA BENGKEL ANDA</span>
          <h2>
            Stok rapi.
            <br />
            Bengkel lancar.
          </h2>
          <p>
            Temukan sparepart dan catat penjualan bengkel dalam satu tempat.
          </p>
        </div>
      </aside>
      <section className="auth-form-panel">
        <div className="auth-toplink">
          {mode === "login" ? (
            <>
              Belum punya akun?{" "}
              <Link href="/register">
                Daftar sekarang <ArrowRight size={12} className="inline" />
              </Link>
            </>
          ) : (
            <>
              Sudah punya akun? <Link href="/login">Masuk</Link>
            </>
          )}
        </div>
        <div className="auth-form">
          {success ? (
            <>
              <Success
                title={
                  mode === "register"
                    ? "Pendaftaran berhasil"
                    : mode === "forgot"
                      ? "Periksa instruksi pemulihan"
                      : "Kata sandi diperbarui"
                }
                text={
                  mode === "register"
                    ? "Akun Anda menunggu persetujuan pemilik bengkel. Setelah diaktifkan, Anda dapat masuk dengan email dan kata sandi yang dibuat."
                    : mode === "forgot"
                      ? "Jika email terdaftar dan aktif, instruksi pemulihan akan dikirim. Periksa kotak masuk dan folder spam. Hubungi pemilik bila email belum diterima."
                      : "Semua sesi lama telah diakhiri. Silakan masuk dengan kata sandi yang baru."
                }
              />
              <Link className="button primary full" href="/login">
                Kembali ke halaman masuk <ArrowRight size={16} />
              </Link>
              {mode === "forgot" && (
                <Button
                  className="full mt-3"
                  disabled={cooldown}
                  onClick={() => setSuccess(false)}
                >
                  {cooldown
                    ? "Tunggu 60 detik sebelum meminta ulang"
                    : "Minta tautan lagi"}
                </Button>
              )}
            </>
          ) : (
            <>
              <span className="eyebrow">BENGKEL TERUS JAYA MOTOR</span>
              <h1>{title}</h1>
              <p className="intro">
                {mode === "login"
                  ? "Masuk untuk mengelola stok, transaksi, dan aktivitas bengkel Anda."
                  : mode === "register"
                    ? "Buat akun tim untuk membantu operasional bengkel. Akses akan disetujui oleh pemilik."
                    : mode === "forgot"
                      ? "Masukkan alamat email akun Anda. Kami akan menyiapkan instruksi untuk mengatur ulang kata sandi."
                      : "Gunakan minimal 15 karakter agar akun Anda tetap terlindungi."}
              </p>
              {mode === "register" && (
                <div className="step-indicator">
                  <span className={step === 1 ? "current" : ""}>
                    <b>{step > 1 ? <CheckCircle2 size={14} /> : "1"}</b>Data
                    diri
                  </span>
                  <span>-</span>
                  <span className={step === 2 ? "current" : ""}>
                    <b>2</b>Peran & keamanan
                  </span>
                </div>
              )}
              <form method="post" onSubmit={submit}>
                {mode === "register" && step === 1 && (
                  <Field label="Nama lengkap">
                    <div className="input-icon">
                      <UserRound size={17} />
                      <input
                        required
                        autoComplete="name"
                        placeholder="Nama lengkap Anda"
                        name="name"
                        defaultValue={identity.name}
                        maxLength={80}
                      />
                    </div>
                  </Field>
                )}
                {(mode === "login" ||
                  mode === "forgot" ||
                  (mode === "register" && step === 1)) && (
                  <Field label="Alamat email">
                    <div className="input-icon">
                      <Mail size={17} />
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        placeholder="nama@email.com"
                        name="email"
                        defaultValue={identity.email}
                        maxLength={254}
                      />
                    </div>
                  </Field>
                )}
                {mode === "register" && step === 2 && (
                  <div className="field">
                    <span>Peran di bengkel</span>
                    <div className="role-options">
                      {[
                        {
                          value: "CASHIER",
                          name: "Kasir",
                          text: "Stok, nota, antrean servis, dan kas saya",
                          icon: <UserRound size={15} />,
                        },
                        {
                          value: "MECHANIC",
                          name: "Montir",
                          text: "Lokasi barang, tugas servis, dan ongkos saya",
                          icon: <Wrench size={15} />,
                        },
                      ].map((r) => (
                        <label
                          key={r.value}
                          className={`role-option ${role === r.value ? "selected" : ""}`}
                        >
                          <input
                            type="radio"
                            name="role"
                            value={r.value}
                            checked={role === r.value}
                            onChange={() => setRole(r.value)}
                          />
                          <span>
                            <strong>{r.name}</strong>
                            <small>{r.text}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                    <small>
                      Akun pemilik dibuat secara terbatas oleh administrator.
                    </small>
                  </div>
                )}
                {(mode === "login" ||
                  mode === "reset" ||
                  (mode === "register" && step === 2)) && (
                  <Field
                    label={mode === "reset" ? "Kata sandi baru" : "Kata sandi"}
                    hint={
                      mode !== "login"
                        ? "Minimal 15 karakter. Gunakan frasa yang sulit ditebak."
                        : undefined
                    }
                  >
                    <div className="input-icon">
                      <LockKeyhole size={17} />
                      <input
                        type={show ? "text" : "password"}
                        required
                        minLength={mode === "login" ? 1 : 15}
                        maxLength={128}
                        autoComplete={
                          mode === "login" ? "current-password" : "new-password"
                        }
                        placeholder={
                          mode === "login"
                            ? "Masukkan kata sandi"
                            : "Buat kata sandi yang kuat"
                        }
                        name="password"
                        defaultValue={securityDraft.password}
                      />
                      <button
                        type="button"
                        onClick={() => setShow(!show)}
                        aria-label={
                          show
                            ? "Sembunyikan kata sandi"
                            : "Tampilkan kata sandi"
                        }
                      >
                        {show ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </Field>
                )}
                {(mode === "reset" || (mode === "register" && step === 2)) && (
                  <Field label="Konfirmasi kata sandi">
                    <input
                      type={show ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      minLength={15}
                      placeholder="Ulangi kata sandi"
                      name="confirm"
                      defaultValue={securityDraft.confirm}
                    />
                  </Field>
                )}
                {mode === "login" && (
                  <div className="auth-options">
                    <label className="check-label">
                      <input type="checkbox" name="remember" />
                      Tetap masuk 30 hari di perangkat pribadi
                    </label>
                    <Link className="text-link" href="/forgot-password">
                      Lupa kata sandi?
                    </Link>
                  </div>
                )}
                {mode === "register" && step === 2 && (
                  <label className="check-label items-start">
                    <input
                      required
                      type="checkbox"
                      name="terms"
                      defaultChecked={securityDraft.terms}
                    />
                    <span>
                      Saya akan menggunakan akun untuk operasional bengkel dan
                      menjaga kerahasiaan datanya.
                    </span>
                  </label>
                )}
                <FormError error={error} />
                <Button
                  type="submit"
                  variant="primary"
                  busy={busy}
                  disabled={!ready}
                  className="full"
                >
                  {mode === "login"
                    ? "Masuk ke bengkel"
                    : mode === "register"
                      ? step === 1
                        ? "Lanjutkan"
                        : "Buat akun"
                      : mode === "forgot"
                        ? "Kirim instruksi pemulihan"
                        : "Simpan kata sandi"}
                  <ArrowRight size={17} />
                </Button>
                {mode === "register" && step === 2 && (
                  <Button
                    type="button"
                    onClick={(event) => {
                      const form = event.currentTarget.form;
                      if (form)
                        setSecurityDraft(readSecurity(new FormData(form)));
                      setError("");
                      setStep(1);
                    }}
                  >
                    <ArrowLeft size={16} />
                    Kembali ke data diri
                  </Button>
                )}
                {mode === "forgot" && (
                  <Link
                    className="text-link justify-center text-xs"
                    href="/login"
                  >
                    <ArrowLeft size={14} />
                    Kembali ke halaman masuk
                  </Link>
                )}
              </form>
              <p className="security-caption">
                <ShieldCheck size={14} />
                Sesi aman · Akses sesuai peran
              </p>
            </>
          )}
        </div>
        <p className="auth-footer">
          YONK JAYA · Tim AbanXku · Asah 2026
          <br />
          Bengkel Terus Jaya Motor, Bandung
        </p>
      </section>
    </main>
  );
}
