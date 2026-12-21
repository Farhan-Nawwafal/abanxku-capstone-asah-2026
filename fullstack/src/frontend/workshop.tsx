"use client";
import Link from "next/link";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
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
  CircleHelp,
  Ellipsis,
  ChevronUp,
  LogOut,
  CheckCircle2,
  X,
  RefreshCw,
  ShieldCheck,
  Search,
  ChevronRight,
  WifiOff,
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
import { api, apiPath } from "@/lib/client";
import { clearCheckoutStorage } from "@/lib/checkout-session";
import { announceSessionChange, sessionChanged, sessionChangeKey, workspaceActor } from "@/lib/workspace-actor";
import { WorkspaceQueries } from "./workspace-queries";
import { LoadingRows } from "./loading-rows";
import "./workspace-tools.css";
import { useWorkshopSync } from "./use-workshop-sync";
import { initials, dateLabel, timeLabel } from "@/lib/format";
import { archiveEnd, archiveStart, streamlitOrigin, type AnalysisSelection } from "@/lib/streamlit";
import { Button, Modal, ModalSequence, Badge } from "./ui";
import {
  NotificationInbox,
  useInbox,
  type InboxData,
} from "./notification-inbox";

// Keep server-rendered pages, but only hydrate the module the operator opened.
const Overview = dynamic(() => import("./overview").then(m => m.Overview));
const Inventory = dynamic(() => import("./inventory").then(m => m.Inventory));
const Cashier = dynamic(() => import("./cashier").then(m => m.Cashier));
const Mechanics = dynamic(() => import("./mechanics").then(m => m.Mechanics));
const Assistant = dynamic(() => import("./workshop-modals").then(m => m.Assistant), {
  loading: () => <LoadingRows label="Menyiapkan asisten" />,
});
const BusinessModals = dynamic(() => import("./workshop-modals").then(m => m.BusinessModals), {
  loading: OpeningDialog,
});
const Finance = dynamic(() => import("./finance").then(m => m.Finance), {
  ssr: false,
  loading: () => <LoadingRows label="Memuat keuangan" />,
});
const Settings = dynamic(() => import("./settings").then(m => m.Settings), {
  // Do not accept a team search until its filtering handlers are attached.
  ssr: false,
  loading: () => <LoadingRows label="Memuat pengaturan" />,
});
const Guide = dynamic(() => import("./settings").then(m => m.Guide), {
  loading: () => <LoadingRows label="Memuat panduan" />,
});

const StreamlitModal = dynamic(() => import("./streamlit-modal").then(m => m.StreamlitModal));
const WorkspaceSearch = dynamic(() => import("./workspace-search").then(m => m.WorkspaceSearch), {
  loading: () => <LoadingRows label="Menyiapkan pencarian" />,
});
const Analysis = dynamic(() => import("./analysis").then((m) => m.Analysis), {
  // Mount the filters with their handlers so an early source selection is retained.
  ssr: false,
  loading: () => <LoadingRows label="Memuat analisis" />,
});

export type ModalRequest = {
  kind: string;
  opener?: HTMLElement | null;
  product?: Product;
  sale?: Sale;
  mechanic?: Mechanic;
  date?: string;
  location?: string;
  filters?: Record<string, string>;
};
type WorkshopContext = {
  data: Snapshot;
  reviewProducts: Product[];
  revision: number;
  syncStatus: string;
  lastSignalAge: () => number | null;
  user: User;
  open: (modal: ModalRequest) => void;
  close: () => void;
  refresh: () => Promise<void>;
  refreshAfterSave: () => Promise<void>;
  notify: (message: string, error?: boolean) => void;
};
const Context = createContext<WorkshopContext | null>(null);
export const useWorkshop = () => {
  const c = useContext(Context);
  if (!c) throw new Error("Workshop context missing");
  return c;
};
// The icon, accessible name and both nav bars follow the same DOM attribute.
// Changing a visual preference doesn't need to render the workspace again.
function ThemeToggle() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const restore = () => {
      try {
        root.dataset.theme =
          localStorage.getItem("yonk-theme") === "tinted" ? "tinted" : "clear";
      } catch {
        root.dataset.theme ??= "clear";
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === "yonk-theme" || event.key === null) restore();
    };
    restore();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "tinted" ? "clear" : "tinted";
    root.dataset.theme = next;
    try {
      localStorage.setItem("yonk-theme", next);
    } catch {
      // The current tab still works when persistent storage is disabled.
    }
  };
  return (
    <button type="button" className="icon-button theme-toggle" onClick={toggle}>
      <span className="to-tinted">
        <Moon size={16} aria-hidden="true" />
        <span className="sr-only">Gunakan tema gelap</span>
      </span>
      <span className="to-clear">
        <Sun size={16} aria-hidden="true" />
        <span className="sr-only">Gunakan tema terang</span>
      </span>
    </button>
  );
}
// Trap focus and let the operator cancel while the first dialog is in transit.
function OpeningDialog() {
  const { close } = useWorkshop();
  return (
    <Modal title="Menyiapkan tampilan" onClose={close}>
      <LoadingRows label="Memuat komponen…" />
    </Modal>
  );
}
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
  const { data, revision, syncStatus, lastSynced, refresh, inboxRevision, lastSignalAge } =
    useWorkshopSync(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const { products, reviewProducts } = useMemo(() => {
    const products: Product[] = [];
    const reviewProducts: Product[] = [];
    for (const item of data.products) {
      if (!item.needsReview) products.push(item);
      else if (user.role === "OWNER") reviewProducts.push(item);
    }
    return { products, reviewProducts };
  }, [data.products, user.role]);
  const operationalData = useMemo(() => ({ ...data, products }), [data, products]);
  const [modal, showModal] = useState<ModalRequest | null>(null);
  const setModal = useCallback((next: ModalRequest | null) => {
    // Save focus before the first dynamic import or a transition between dialogs.
    const element = document.activeElement;
    const opener = element instanceof HTMLElement && element !== document.body &&
      !element.closest('[role="dialog"]') ? element : null;
    showModal((current) => next && { ...next, opener: current?.opener ?? opener });
  }, []);
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const params = useSearchParams();
  const [selection, setSelection] = useState<AnalysisSelection>(() => {
    const tab = params.get("tab");
    return {
      tab: tab === "restock" || tab === "bundling" ? tab : "performance",
      source: "live",
      from: data.today.slice(0, 7) + "-01",
      to: data.today,
      category: "",
      status: "all",
    };
  });
  const creatingInvoice = module === "kasir" && params.get("buat") === "1";
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.shiftKey || event.defaultPrevented ||
          !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      setModal({ kind: "search" });
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [setModal]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(id);
  }, [toast]);
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );
  const inbox = useInbox(user.id, inboxRevision, notify);
  const refreshAfterSave = useCallback(async () => {
    try {
      await refresh();
    } catch {
      notify("Perubahan sudah tersimpan. Tampilan akan diperbarui saat koneksi pulih.");
    }
  }, [refresh, notify]);
  const context = useMemo<WorkshopContext>(() => ({
    data: operationalData,
    reviewProducts,
    revision,
    syncStatus,
    lastSignalAge,
    user,
    open: setModal,
    close: () => setModal(null),
    refresh,
    refreshAfterSave,
    notify,
  }), [operationalData, reviewProducts, revision, syncStatus, lastSignalAge, user, refresh, refreshAfterSave, notify, setModal]);
  // Keep the active page mounted and stable when only the toolbar or a dialog changes.
  const content = useMemo(() => {
    switch (module) {
      case "dashboard": return <Overview />;
      case "stok": return <Inventory key={params.get("q")} />;
      case "kasir": return <Cashier key={params.get("nota")} />;
      case "montir": return <Mechanics key={params.get("montir")} />;
      case "keuangan": return <Finance />;
      case "analisis": return <Analysis selection={selection} onChange={setSelection} />;
      case "pengaturan": return <Settings />;
      case "panduan": return <Guide />;
    }
  }, [module, selection, params]);
  const actor = workspaceActor(user);
  const [sessionEnded, setSessionEnded] = useState(false);
  useEffect(() => {
    if (!sessionEnded) return;
    // Unmount the checkout and its unsaved-changes prompt before navigating.
    clearCheckoutStorage();
    window.location.replace("/login");
  }, [sessionEnded]);
  useEffect(() => {
    function onAccountChange(event: StorageEvent) {
      if (event.key !== sessionChangeKey || event.storageArea !== localStorage) return;
      if (!sessionChanged(actor, event.newValue)) return;
      setSessionEnded(true);
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("storage", onAccountChange);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("storage", onAccountChange);
      window.removeEventListener("pageshow", restore);
    };
  }, [actor]);
  const logout = async () => {
    try {
      await api("auth/logout", "POST");
      announceSessionChange("logout");
      setSessionEnded(true);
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
  const mobileNav = allowedNav.filter(({ id }) =>
    id !== "analisis" && (id !== "montir" || user.role === "MECHANIC"),
  );
  const inMore = !mobileNav.some(({ id }) => id === module);
  const moreLabel = module === "pengaturan" ? "Setelan" : module === "panduan"
    ? "Panduan" : module === "montir" ? "Montir" : "Analisis";
  const MoreIcon = module === "pengaturan" ? Settings2 : module === "panduan"
    ? CircleHelp : module === "montir" ? Wrench : ChartNoAxesCombined;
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
  else if (module === "analisis" && user.role === "OWNER") {
    const address = data.settings.streamlitUrl;
    const teamDashboard = address && new URL(address).origin === streamlitOrigin;
    const inventory = selection.tab === "restock";
    const invalidRange = !selection.from || !selection.to || selection.from > selection.to ||
      (selection.source === "historical" && (selection.from < archiveStart || selection.to > archiveEnd));
    if (!address) {
      action = <Button disabled>Dasbor Streamlit belum tersedia</Button>;
    } else if (teamDashboard && !inventory && invalidRange) {
      action = <Button disabled title="Periksa rentang tanggal">Dasbor Streamlit</Button>;
    } else {
      action = (
        <Button variant="primary" onClick={() => setModal({ kind: "streamlit" })}>
          Dasbor Streamlit <ChartNoAxesCombined size={16} />
        </Button>
      );
    }
  }
  if (sessionEnded) return <LoadingRows label="Menutup ruang kerja" />;
  const connected = syncStatus === "Pembaruan langsung aktif";
  const lastRead = lastSynced ? timeLabel(lastSynced) + " WIB" : "";
  const syncLabel = refreshing ? "Memperbarui" :
    connected ? (lastSynced ? "Diperbarui" : "Memuat data") :
    syncStatus.startsWith("Menghubungkan") ? "Menghubungkan" :
    syncStatus === "Luring" ? "Luring" : "Perlu diperbarui";
  return (
    <Context.Provider value={context}>
      <WorkspaceQueries key={user.id + ":" + user.role}>
      <div className="app-container">
        <header className="topbar">
          <Link href="/dashboard" className="brand">
            <img
              className="brand-mark"
              src={
                data.settings.photoVersion
                  ? apiPath(`photos/workshop?v=${data.settings.photoVersion}`)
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
              type="button" className="icon-button workspace-lookup"
              onClick={() => setModal({ kind: "search" })}
              aria-label="Pencarian global" aria-haspopup="dialog"
              aria-expanded={modal?.kind === "search"}
              aria-keyshortcuts="Control+k Meta+k" title="Cari di ruang kerja (Ctrl+K atau ⌘K)"
            >
              <Search size={17} aria-hidden="true" />
              <span>Cari</span><kbd>Ctrl K</kbd>
            </button>
            <ThemeToggle />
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
                    src={apiPath(`photos/profile?v=${user.photoVersion}`)}
                    alt=""
                  />
                ) : (
                  initials(user.name)
                )}
              </span>
            </button>
          </div>
        </header>
        <main id="main-content" className="page-enter" data-workshop-actor={actor}>
          <div className="workspace-meta">
            <div className="breadcrumb workspace-trail">
              <span>Ruang kerja</span>
              <ChevronRight size={13} aria-hidden="true" />
              <strong title={data.settings.name}>{data.settings.name}</strong>
            </div>
            <div className="workspace-sync" data-paused={!connected}>
              <span id="workspace-update" role="status" title={syncStatus}>
                {syncStatus === "Luring" && <WifiOff size={14} aria-hidden="true" />}
                {syncLabel}
                {lastSynced && !refreshing && (
                  <time dateTime={lastSynced.toISOString()}
                    aria-label={"Sinkronisasi terakhir " + dateLabel(lastSynced) + " pukul " + lastRead}>
                    {lastRead}
                  </time>
                )}
              </span>
              <button type="button" className="workspace-refresh"
                aria-label="Muat ulang data" aria-describedby="workspace-update"
                title="Muat ulang data" disabled={refreshing || syncStatus === "Luring"}
                aria-busy={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  try {
                    await refresh();
                    notify("Data bengkel sudah diperbarui.");
                  } catch (e) {
                    notify((e as Error).message, true);
                  } finally {
                    setRefreshing(false);
                  }
                }}>
                <RefreshCw size={15} aria-hidden="true" className={refreshing ? "spin" : ""} />
              </button>
            </div>
          </div>
          <section className="page-heading">
            <div className="heading-left">
              <div>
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
          {content}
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
        {mobileNav.map((n) => (
          <Link
            key={n.id}
            href={`/${n.id}`}
            aria-current={module === n.id ? "page" : undefined}
          >
            <n.icon size={21} aria-hidden="true" />
            <span>
              {n.id === "stok" ? "Stok" : n.id === "kasir" ? "Kasir"
                : n.id === "montir" ? "Tugas saya" : navLabel(n.id, n.label)}
            </span>
          </Link>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={modal?.kind === "menu"}
          aria-current={inMore ? "location" : undefined}
          aria-label={inMore ? `${moreLabel}, buka menu Lainnya` : "Lainnya"}
          onClick={() => setModal({ kind: "menu" })}
        >
          {inMore ? (
            <>
              <MoreIcon size={21} aria-hidden="true" />
              <ChevronUp className="menu-cue" size={12} aria-hidden="true" />
            </>
          ) : <Ellipsis size={21} aria-hidden="true" />}
          <span>{inMore ? moreLabel : "Lainnya"}</span>
        </button>
      </nav>
      {modal?.kind === "search" && (
        <Modal title="Pencarian global" description="Cari di ruang kerja sesuai akses akun Anda." onClose={() => setModal(null)}>
          <WorkspaceSearch close={() => setModal(null)} />
        </Modal>
      )}
      {modal && !["search", "menu", "notifications", "assistant", "profile-menu", "streamlit"].includes(modal.kind) && (
        <ModalSequence opener={modal.opener}>
          <BusinessModals request={modal} />
        </ModalSequence>
      )}
      {modal?.kind === "streamlit" &&
        module === "analisis" &&
        data.settings.streamlitUrl &&
        user.role === "OWNER" && (
          <StreamlitModal
            key={data.settings.streamlitUrl}
            address={data.settings.streamlitUrl}
            revision={revision}
            selection={selection}
            onClose={(next) => {
              if (next) setSelection(next);
              setModal(null);
            }}
          />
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
            {([
              ...allowedNav,
              { id: "pengaturan", label: "Pengaturan", icon: Settings2 },
              { id: "panduan", label: "Panduan", icon: CircleHelp },
            ] as const).map((n) => (
              <Link
                key={n.id}
                href={`/${n.id}`}
                aria-current={module === n.id ? "page" : undefined}
                onClick={() => setModal(null)}
              >
                <n.icon size={19} aria-hidden="true" />
                <span>{navLabel(n.id, n.label)}</span>
              </Link>
            ))}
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
      </WorkspaceQueries>
    </Context.Provider>
  );
}
