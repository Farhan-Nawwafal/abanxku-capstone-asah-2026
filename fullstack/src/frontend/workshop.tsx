"use client";
import Link from "next/link";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Boxes,
  ReceiptText,
  Wrench,
  Wallet,
  ChartNoAxesCombined,
  Settings2,
  Bell,
  MessageCircle,
  Sun,
  Moon,
  Plus,
  ArrowUpRight,
  CircleHelp,
  Menu,
  LogOut,
  CheckCircle2,
  X,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type {
  Snapshot,
  User,
  Module,
  Product,
  Sale,
  Mechanic,
} from "@/lib/types";
import { canOpenModule } from "@/lib/access";
import { api } from "@/lib/client";
import { initials, dateLabel } from "@/lib/format";
import { streamlitOrigin } from "@/lib/streamlit";
import { Button, Modal, ModalSequence, Badge } from "./ui";
import { Assistant, BusinessModals } from "./workshop-modals";
import { Overview } from "./overview";
import { Inventory } from "./inventory";
import { Cashier } from "./cashier";
import { Mechanics } from "./mechanics";
import { Finance } from "./finance";
import { Analysis } from "./analysis";
import {
  NotificationInbox,
  useInbox,
  type InboxData,
} from "./notification-inbox";
import { Settings, Guide } from "./settings";

export type ModalRequest = {
  kind: string;
  product?: Product;
  sale?: Sale;
  mechanic?: Mechanic;
  date?: string;
  location?: string;
  filters?: Record<string, string>;
};
type WorkshopContext = {
  data: Snapshot;
  revision: number;
  syncStatus: string;
  user: User;
  open: (modal: ModalRequest) => void;
  close: () => void;
  refresh: () => Promise<void>;
  notify: (message: string, error?: boolean) => void;
};
const Context = createContext<WorkshopContext | null>(null);
export const useWorkshop = () => {
  const c = useContext(Context);
  if (!c) throw new Error("Workshop context missing");
  return c;
};
export const navigation = [
  { id: "dashboard", label: "Dasbor", icon: LayoutDashboard },
  { id: "stok", label: "Stok & Lokasi", icon: Boxes },
  { id: "kasir", label: "Kasir & Nota", icon: ReceiptText },
  { id: "montir", label: "Montir", icon: Wrench },
  { id: "keuangan", label: "Keuangan", icon: Wallet },
  { id: "analisis", label: "Analisis", icon: ChartNoAxesCombined },
] as const;
const headings: Record<Module, [string, string]> = {
  dashboard: [
    "Bengkel dalam kendali.",
    "Pantau aktivitas, stok, dan transaksi bengkel Anda hari ini.",
  ],
  stok: [
    "Stok & Lokasi",
    "Temukan sparepart lebih cepat. Stok dan lokasi tersusun rapi.",
  ],
  kasir: [
    "Kasir & Nota",
    "Satu nota untuk barang dan jasa. Semua tercatat dengan rapi.",
  ],
  montir: [
    "Montir & Ongkos Kerja",
    "Pekerjaan terpantau, ongkos kerja terhitung dengan jelas.",
  ],
  keuangan: [
    "Keuangan Bengkel",
    "Pahami pemasukan dan pengeluaran dari hari ke hari.",
  ],
  analisis: [
    "Analisis Bengkel",
    "Ubah data penjualan menjadi keputusan yang lebih terarah.",
  ],
  pengaturan: [
    "Pengaturan",
    "Kelola akun, akses tim, dan preferensi ruang kerja Anda.",
  ],
  panduan: [
    "Panduan Penggunaan",
    "Pelajari cara mencari barang, mencatat transaksi, dan melihat hasil penjualan.",
  ],
};
export function Workshop({
  module,
  user,
  initialData,
}: {
  module: Module;
  user: User;
  initialData: Snapshot;
}) {
  const [data, setData] = useState(initialData);
  const [revision, setRevision] = useState(0);
  const [syncStatus, setSyncStatus] = useState(
    "Menghubungkan pembaruan langsung…",
  );
  const [modal, setModal] = useState<ModalRequest | null>(null);
  const [theme, setTheme] = useState("clear");
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const router = useRouter();
  const params = useSearchParams();
  const creatingInvoice = module === "kasir" && params.get("buat") === "1";
  useEffect(() => {
    const saved = localStorage.getItem("yonk-theme") ?? "clear";
    document.documentElement.dataset.theme = saved;
    // Load a persisted preference after hydration without changing server markup.
    requestAnimationFrame(() => setTheme(saved));
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(id);
  }, [toast]);
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );
  const [inboxUpdates, setInboxUpdates] = useState(0);
  const inbox = useInbox(user.id, revision + inboxUpdates, notify);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setData(await api<Snapshot>("snapshot"));
      setRevision((value) => value + 1);
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fetching = false;
    let pending = false;
    let active = true;
    const reload = async () => {
      if (document.hidden || !active) return;
      if (fetching) {
        pending = true;
        return;
      }
      fetching = true;
      try {
        await refresh();
      } catch {
        setSyncStatus("Koneksi terputus · mencoba kembali otomatis");
      } finally {
        fetching = false;
        if (pending) {
          pending = false;
          void reload();
        }
      }
    };
    const queue = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.hidden) setInboxUpdates((v) => v + 1);
        else void reload();
      }, 180);
    };
    const connect = () => {
      source?.close();
      source = new EventSource("/api/events");
      source.addEventListener("ready", () => {
        setSyncStatus("Pembaruan langsung aktif");
        queue();
      });
      source.addEventListener("change", queue);
      source.addEventListener("expired", () => {
        source?.close();
        router.replace("/login");
      });
      source.onerror = () =>
        setSyncStatus("Menghubungkan ulang · cadangan cek 30 detik");
    };
    const visibility = () => {
      connect();
      if (!document.hidden) queue();
    };
    connect();
    const fallback = setInterval(queue, 30000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", visibility);
    return () => {
      active = false;
      source?.close();
      clearTimeout(timer);
      clearInterval(fallback);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", visibility);
    };
  }, [refresh, router]);
  const toggleTheme = () => {
    const next = theme === "clear" ? "tinted" : "clear";
    setTheme(next);
    localStorage.setItem("yonk-theme", next);
    document.documentElement.dataset.theme = next;
  };
  const logout = async () => {
    try {
      await api("auth/logout", "POST");
      router.replace("/login");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    }
  };
  const allowedNav = navigation.filter((n) => canOpenModule(user.role, n.id));
  const sectionNames: Partial<Record<Module, [string, string]>> =
    user.role === "CASHIER"
      ? {
          dashboard: [
            "Meja kasir",
            "Layani pelanggan, pilih montir, dan terima pembayaran.",
          ],
          montir: [
            "Antrean montir",
            "Lihat ketersediaan montir dan ikuti progres servis pelanggan.",
          ],
          keuangan: [
            "Kas saya",
            "Periksa pemasukan dan pengeluaran yang tercatat atas akun Anda.",
          ],
        }
      : user.role === "MECHANIC"
        ? {
            montir: [
              "Pekerjaan dan ongkos saya",
              "Perbarui tugas servis dan periksa pembayaran ongkos Anda.",
            ],
          }
        : {};
  if (user.role !== "OWNER") {
    sectionNames.pengaturan = [
      "Profil saya",
      "Kelola nama dan foto akun Anda.",
    ];
    sectionNames.panduan = [
      "Panduan kerja",
      "Langkah penggunaan untuk pekerjaan Anda di bengkel.",
    ];
  }
  const navLabel = (id: Module, fallback: string) =>
    id === "keuangan" && user.role === "CASHIER"
      ? "Kas saya"
      : id === "montir" && user.role === "MECHANIC"
        ? "Pekerjaan saya"
        : fallback;
  const [title, subtitle] =
    module === "dashboard"
      ? user.role === "MECHANIC"
        ? [
            "Ruang kerja montir",
            "Lihat tugas servis, lokasi barang, dan ongkos Anda.",
          ]
        : (sectionNames.dashboard ?? [
            data.settings.heroTitle,
            data.settings.heroSubtitle,
          ])
      : creatingInvoice
        ? [
            "Buat nota",
            "Pilih barang atau jasa, lalu lengkapi rincian pembayaran.",
          ]
        : (sectionNames[module] ?? headings[module]);
  let action: ReactNode = null;
  if (
    user.role !== "MECHANIC" &&
    ["dashboard", "kasir"].includes(module) &&
    !creatingInvoice
  )
    action = (
      <Link href="/kasir?buat=1" className="button primary">
        <Plus size={16} />
        Buat nota baru
      </Link>
    );
  else if (module === "stok" && user.role !== "MECHANIC")
    action = (
      <Button variant="primary" onClick={() => setModal({ kind: "product" })}>
        <Plus size={16} />
        Tambah barang
      </Button>
    );
  else if (module === "montir" && user.role === "OWNER")
    action = (
      <Button variant="primary" onClick={() => setModal({ kind: "mechanic" })}>
        <Plus size={16} />
        Tambah montir
      </Button>
    );
  else if (module === "keuangan")
    action = (
      <Button variant="primary" onClick={() => setModal({ kind: "cash" })}>
        <Plus size={16} />
        Catat transaksi
      </Button>
    );
  else if (module === "analisis")
    action =
      data.settings.streamlitUrl &&
      new URL(data.settings.streamlitUrl).origin === streamlitOrigin ? (
        <Button
          variant="primary"
          onClick={() => setModal({ kind: "streamlit" })}
        >
          Dasbor Streamlit <ChartNoAxesCombined size={16} />
        </Button>
      ) : data.settings.streamlitUrl ? (
        <a
          className="button primary"
          href={data.settings.streamlitUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Dasbor Streamlit <ArrowUpRight size={16} />
        </a>
      ) : (
        <Button disabled title="URL dasbor belum diatur oleh pemilik">
          Dasbor Streamlit belum tersedia
        </Button>
      );
  return (
    <Context.Provider
      value={{
        data,
        revision,
        syncStatus,
        user,
        open: setModal,
        close: () => setModal(null),
        refresh,
        notify,
      }}
    >
      <div className="app-container">
        <header className="topbar">
          <Link href="/dashboard" className="brand">
            <img
              className="brand-mark"
              src={
                data.settings.photoVersion
                  ? `/api/photos/workshop?v=${data.settings.photoVersion}`
                  : "/icon.svg"
              }
              alt=""
            />
            <span>
              <strong>YONK JAYA</strong>
              <small>Stok Rapi, Bengkel Lancar</small>
            </span>
          </Link>
          <nav aria-label="Navigasi utama" className="desktop-nav">
            {allowedNav.map((n) => (
              <Link
                key={n.id}
                href={`/${n.id}`}
                className={`nav-link ${module === n.id ? "active" : ""}`}
                aria-current={module === n.id ? "page" : undefined}
              >
                <n.icon size={14} />
                {navLabel(n.id, n.label)}
              </Link>
            ))}
          </nav>
          <div className="topbar-tools">
            <button
              className="icon-button optional-tool"
              aria-label="Muat ulang data"
              title="Muat ulang data"
              onClick={() => refresh().catch((e) => notify(e.message, true))}
            >
              <RefreshCw size={16} className={refreshing ? "spin" : ""} />
            </button>
            <button
              className="icon-button"
              onClick={toggleTheme}
              aria-label={
                theme === "clear" ? "Gunakan tema gelap" : "Gunakan tema terang"
              }
            >
              {theme === "clear" ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button
              className="icon-button relative"
              onClick={() => setModal({ kind: "notifications" })}
              aria-label={`Notifikasi: ${inbox.data.unread} belum dibaca`}
              title="Pemberitahuan"
              aria-haspopup="dialog"
              aria-expanded={modal?.kind === "notifications"}
            >
              <Bell size={16} />
              {inbox.data.unread > 0 && (
                <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-rose-500" />
              )}
            </button>
            <button
              className="icon-button message-trigger"
              onClick={() => setModal({ kind: "assistant" })}
              aria-label="Buka asisten bengkel"
              aria-haspopup="dialog"
              aria-expanded={modal?.kind === "assistant"}
              title="Asisten bengkel"
            >
              <MessageCircle size={19} />
            </button>
            <Link
              className="icon-button hide-mobile"
              href="/pengaturan"
              aria-label="Pengaturan"
            >
              <Settings2 size={16} />
            </Link>
            <button
              className="profile-button"
              onClick={() => setModal({ kind: "profile-menu" })}
              aria-label={`Akun ${user.name}`}
            >
              <span className="avatar">
                {user.photoVersion ? (
                  <img
                    src={`/api/photos/profile?v=${user.photoVersion}`}
                    alt=""
                  />
                ) : (
                  initials(user.name)
                )}
              </span>
            </button>
          </div>
        </header>
        <main id="main-content" className="page-enter">
          <section className="page-heading">
            <div className="heading-left">
              <div>
                <div className="breadcrumb">
                  Ruang kerja <span>/</span> {data.settings.name}
                </div>
                <h1>{title}</h1>
                <p>{subtitle}</p>
              </div>
            </div>
            <div className="heading-actions">
              {module === "keuangan" && user.role === "OWNER" && (
                <Button onClick={() => setModal({ kind: "export" })}>
                  Ekspor laporan
                </Button>
              )}
              {action}
            </div>
          </section>
          {data.settings.announcement && (
            <p className="info-box">{data.settings.announcement}</p>
          )}
          {module === "dashboard" && <Overview />}
          {module === "stok" && <Inventory />}
          {module === "kasir" && <Cashier />}
          {module === "montir" && <Mechanics />}
          {module === "keuangan" && <Finance />}
          {module === "analisis" && <Analysis />}
          {module === "pengaturan" && <Settings />}
          {module === "panduan" && <Guide />}
        </main>
        <footer className="page-footer">
          <span>© 2026 YONK JAYA · Bengkel Terus Jaya Motor · A26-CS049</span>
          <div className="row">
            <span className="footer-status">
              <span />
              {dateLabel(data.today)} · WIB
            </span>
            <Link href="/panduan" className="row">
              <CircleHelp size={12} />
              Panduan
            </Link>
          </div>
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="Navigasi ponsel">
        {(user.role === "MECHANIC"
          ? allowedNav
          : [navigation[0], navigation[1], navigation[2], navigation[4]]
        ).map((n) => (
          <Link
            key={n.id}
            href={`/${n.id}`}
            aria-current={module === n.id ? "page" : undefined}
            className={`${module === n.id ? "active" : ""} ${n.id === "kasir" ? "central" : ""}`}
          >
            <n.icon size={19} />
            {n.id === "stok"
              ? "Stok"
              : n.id === "kasir"
                ? "Kasir"
                : navLabel(n.id, n.label)}
          </Link>
        ))}
        <button
          className={
            ["analisis", "pengaturan", "panduan"].includes(module) ||
            (module === "montir" && user.role !== "MECHANIC")
              ? "active"
              : ""
          }
          onClick={() => setModal({ kind: "menu" })}
        >
          <Menu size={19} />
          Lainnya
        </button>
      </nav>
      {modal && (
        <ModalSequence>
          <BusinessModals request={modal} />
        </ModalSequence>
      )}
      {modal?.kind === "streamlit" &&
        module === "analisis" &&
        user.role === "OWNER" && (
          <Modal title="Dasbor Streamlit" wide onClose={() => setModal(null)}>
            <a
              href={data.settings.streamlitUrl}
              className="button mb-3"
              target="_blank"
              rel="noopener noreferrer"
            >
              Buka di tab baru <ArrowUpRight size={16} />
            </a>
            <iframe
              className="streamlit-frame"
              title="Dasbor kinerja Bengkel Terus Jaya Motor"
              referrerPolicy="no-referrer"
              src={(() => {
                const url = new URL(data.settings.streamlitUrl);
                url.searchParams.set("embed", "true");
                return url.href;
              })()}
            />
          </Modal>
        )}
      {(modal?.kind === "notifications" || modal?.kind === "assistant") && (
        <Modal
          title={
            modal.kind === "assistant" ? "Asisten bengkel" : "Pemberitahuan"
          }
          description={
            modal.kind === "assistant"
              ? "Tanyakan tentang pekerjaan atau kondisi bengkel."
              : "Pembaruan operasional dan temuan model sesuai akses akun Anda."
          }
          side
          onClose={() => setModal(null)}
        >
          {modal.kind === "assistant" ? (
            <Assistant />
          ) : (
            <NotificationInbox
              data={inbox.data}
              sound={inbox.sound}
              onSound={inbox.changeSound}
              error={inbox.error}
              onClose={() => setModal(null)}
              onRead={async (id) => {
                await api("notifications/read", "POST", id ? { id } : {});
                inbox.setData(await api<InboxData>("notifications"));
              }}
            />
          )}
        </Modal>
      )}
      {modal?.kind === "profile-menu" && (
        <Modal
          title={user.name}
          description={user.email}
          onClose={() => setModal(null)}
        >
          <div className="stack">
            <Badge tone="info">
              {user.role === "OWNER"
                ? "Pemilik / Admin"
                : user.role === "CASHIER"
                  ? "Kasir"
                  : "Montir"}
            </Badge>
            <Link href="/pengaturan" className="button secondary">
              <Settings2 size={16} />
              {user.role === "OWNER" ? "Kelola sistem & tim" : "Profil saya"}
            </Link>
            <Link href="/panduan" className="button secondary">
              <CircleHelp size={16} />
              Panduan penggunaan
            </Link>
            <Button variant="danger" onClick={logout}>
              <LogOut size={16} />
              Keluar dari akun
            </Button>
          </div>
        </Modal>
      )}
      {modal?.kind === "menu" && (
        <Modal title="Menu bengkel" onClose={() => setModal(null)}>
          <div className="mobile-menu-grid">
            {allowedNav.map((n) => (
              <Link key={n.id} href={`/${n.id}`} onClick={() => setModal(null)}>
                <n.icon size={19} />
                {navLabel(n.id, n.label)}
              </Link>
            ))}
            <Link href="/pengaturan">
              <Settings2 size={19} />
              Pengaturan
            </Link>
            <Link href="/panduan">
              <CircleHelp size={19} />
              Panduan
            </Link>
          </div>
        </Modal>
      )}
      {toast && (
        <div
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <ShieldCheck size={19} /> : <CheckCircle2 size={19} />}
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            aria-label="Tutup pemberitahuan"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
