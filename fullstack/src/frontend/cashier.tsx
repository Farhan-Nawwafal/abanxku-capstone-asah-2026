"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Plus,
  Minus,
  Trash2,
  Package,
  Search,
  Wrench,
  ArrowLeft,
  CreditCard,
  Save,
  UserRound,
} from "lucide-react";
import { availability, vehicleKey } from "@/lib/service-work";
import {
  hasUnfinishedService,
  recentPaidInvoice,
  recentUnpaidInvoices,
} from "@/lib/workshop-handoff";
import { catalogMatch } from "@/lib/stock-locations";
import {
  cartQuantity,
  customerEstimate,
  partPickList,
  serviceReview,
} from "@/lib/workday";
import styles from "./workshop-handoff.module.css";
import { useWorkshop } from "./workshop";
import { InvoiceList, OperatingKpis } from "./overview";
import { Button, Field, Modal, FormError, Badge, Empty } from "./ui";
import { dateLabel, money } from "@/lib/format";
import { api } from "@/lib/client";
import type { CartLine, Sale } from "@/lib/types";
import { PaymentFields } from "./workshop-modals";
import { validCash } from "@/lib/cash-tools";
import { compareAssignments, repeatItems } from "@/lib/counter-review";
import {
  checkoutDraft,
  matchesCheckout,
  pendingPayment,
  rejectedCheckout,
  type CheckoutDraft,
} from "@/lib/checkout-storage";
import { CheckoutCheck, PaymentCheck } from "./checkout-check";
import { VehicleHistory } from "./vehicle-history";

const subscribe = () => () => {};
export function Cashier() {
  const { user } = useWorkshop();
  const creating = useSearchParams().get("buat") === "1";
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!creating)
    return (
      <>
        {ready && <Recovery key={user.id} />}
        <OperatingKpis />
        <InvoiceList />
      </>
    );
  return ready ? <Checkout key={user.id} /> : null;
}

function Recovery() {
  const { user } = useWorkshop();
  const router = useRouter();
  const [id, setId] = useState(() => pendingPayment(user.id).read());
  const [draft] = useState(() => checkoutDraft(user.id).read());
  useEffect(() => {
    const update = () => setId(pendingPayment(user.id).read());
    window.addEventListener("yonk-payment-pending", update);
    return () => window.removeEventListener("yonk-payment-pending", update);
  }, [user.id]);
  return (
    <>
      {id && (
        <div className="glass p-5 mt-5">
          <PaymentCheck saleId={id} onDone={() => setId(null)} />
        </div>
      )}
      {draft && (
        <div className="glass row space-between flex-wrap p-5 mt-5">
          <span>
            {draft.status ? "Transaksi belum terkonfirmasi" : "Draf di tab ini"}{" "}
            · {draft.lines.length} item
          </span>
          <Button onClick={() => router.push("/kasir?buat=1")}>
            {draft.status ? "Periksa transaksi" : "Lanjutkan draf"}
          </Button>
        </div>
      )}
    </>
  );
}

function Checkout() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, user, open, refreshAfterSave, refresh, notify, syncStatus } =
    useWorkshop();
  const [draft] = useState(() => checkoutDraft(user.id).read());
  const [cart, setCart] = useState<CartLine[]>(
    () =>
      draft?.lines ??
      [...new Set((params.get("bundle") ?? "").split(","))]
        .slice(0, 100)
        .map((id) => data.products.find((p) => p.id === id))
        .filter((p) => p !== undefined)
        .map((p) => ({
          productId: p.id,
          name: p.name,
          kind: "product",
          quantity: 1,
          price: p.sellPrice,
          wage: 0,
        })),
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [catalogLimit, setCatalogLimit] = useState(30);
  const grid = useRef<HTMLDivElement>(null);
  function restartCatalog() {
    setCatalogLimit(30);
    grid.current?.scrollTo(0, 0);
  }
  const [customer, setCustomer] = useState(draft?.customer ?? "");
  const [plate, setPlate] = useState(draft?.plate ?? "");
  const registration = vehicleKey(plate);
  const unpaid = recentUnpaidInvoices(data.sales, plate);
  const previous = unpaid.length
    ? undefined
    : recentPaidInvoice(data.sales, plate);
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [discount, setDiscount] = useState(draft?.discount ?? 0);
  const assignable = useMemo(
    () => data.mechanics.filter((m) => m.active).sort(compareAssignments),
    [data.mechanics],
  );
  const hasService = cart.some((line) => line.kind === "service");
  const requested = params.get("montir");
  const [service, setService] = useState(Boolean(requested && !draft));
  const [editing, setEditing] = useState<number | null>(null);
  const [quantityEdit, setQuantityEdit] = useState<{
    id: string;
    value: string;
  } | null>(null);
  const initialService = {
    name: "Servis ringan",
    price: 50000,
    mechanicId:
      requested === null
        ? (assignable[0]?.id ?? "")
        : (assignable.find((m) => m.id === requested)?.id ?? ""),
    wage: 25000,
    difficulty: "Ringan" as "Ringan" | "Sedang" | "Berat",
  };
  const [serviceForm, setServiceForm] = useState(initialService);
  const review = service && serviceReview(cart, serviceForm, editing);
  function closeService() {
    setEditing(null);
    setServiceForm(initialService);
    setService(false);
  }
  const [pay, setPay] = useState(false);
  const [mobileCart, setMobileCart] = useState(false);
  const cartHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mobileCart) cartHeading.current?.focus();
  }, [mobileCart]);
  const [discard, setDiscard] = useState(false);
  const [destination, setDestination] = useState("/kasir");
  const [method, setMethod] = useState<string>(draft?.method ?? "CASH");
  const [tendered, setTendered] = useState(draft?.tendered ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestKey, setRequestKey] = useState(
    () => draft?.requestKey ?? crypto.randomUUID(),
  );
  const [pending, setPending] = useState(draft?.status ?? null);
  const submitting = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const warned = useRef(false);
  const dirty = !!(cart.length || customer || plate || notes || discount);
  useEffect(() => {
    if (busy || submitting.current || pending) return;
    const saved = checkoutDraft(user.id).write(
      dirty
        ? {
            requestKey,
            customer,
            plate,
            notes,
            discount,
            lines: cart,
            status: null,
            method: method as CheckoutDraft["method"],
            tendered: 0,
          }
        : null,
    );
    if (!saved && dirty && !warned.current) {
      warned.current = true;
      notify(
        "Draf tidak dapat dicadangkan di tab ini. Jangan muat ulang halaman.",
        true,
      );
    }
  }, [
    busy,
    pending,
    dirty,
    user.id,
    requestKey,
    customer,
    plate,
    notes,
    discount,
    cart,
    method,
    notify,
  ]);
  useEffect(() => {
    if (pending || busy) return;
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.repeat ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if (event.key === "F2") {
        event.preventDefault();
        setMobileCart(false);
        requestAnimationFrame(() => search.current?.select());
      } else if (event.key === "F4") {
        event.preventDefault();
        setService(true);
      } else if (event.key === "F8") {
        event.preventDefault();
        setMobileCart(true);
        cartHeading.current?.focus();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [pending, busy]);
  const subtotal = cart.reduce((n, l) => n + l.price * l.quantity, 0);
  const total = Math.max(0, subtotal - discount);
  const invalidCash = method === "CASH" && !validCash(tendered);
  const inventory = useMemo(
    () => new Map(data.products.map((item) => [item.id, item])),
    [data.products],
  );
  const repeat = useMemo(
    () => (previous ? repeatItems(previous.lines, inventory) : []),
    [previous, inventory],
  );
  const picking = useMemo(
    () => partPickList(cart, inventory),
    [cart, inventory],
  );
  const quantityItem = quantityEdit ? inventory.get(quantityEdit.id) : null;
  const maxQuantity = Math.min(quantityItem?.stock ?? 0, 1000);
  const quantity =
    quantityEdit && cartQuantity(quantityEdit.value, maxQuantity);
  const stale =
    syncStatus === "Luring" || syncStatus === "Data belum diperbarui";
  async function copyText(text: string, success: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify(success);
    } catch {
      notify("Izinkan akses papan klip atau salin teks secara manual.", true);
    }
  }
  const categories = useMemo(
    () => [...new Set(data.products.map((p) => p.category))].sort(),
    [data.products],
  );
  const catalog = useMemo(() => {
    const matches = catalogMatch(query);
    return data.products.filter(
      (p) => (!category || p.category === category) && matches(p),
    );
  }, [category, data.products, query]);
  const scannerCode = query.trim().toUpperCase();
  const exact = scannerCode
    ? catalog.find((item) => item.sku.toUpperCase() === scannerCode)
    : undefined;
  const stockError = cart.find(
    (l) => l.productId && l.quantity > (inventory.get(l.productId)?.stock ?? 0),
  );
  const priceError = cart.find((line) => {
    const product = line.productId && inventory.get(line.productId);
    return product && product.sellPrice !== line.price;
  });
  const latest = priceError?.productId && inventory.get(priceError.productId);
  const inactive = cart.find(
    (line) =>
      line.kind === "service" &&
      !assignable.some((m) => m.id === line.mechanicId),
  );
  const conflict = stockError
    ? `Stok ${stockError.name} tidak cukup. Kurangi jumlah atau hapus barang.`
    : priceError && latest
      ? `Harga ${priceError.name} berubah dari ${money(priceError.price)} menjadi ${money(latest.sellPrice)}.`
      : inactive
        ? `Montir untuk ${inactive.name} tidak tersedia. Pilih Ubah jasa untuk mengganti montir.`
        : subtotal > 1_000_000_000
          ? "Total nota melampaui batas Rp1 miliar."
          : discount < 0 || discount > subtotal || !Number.isInteger(discount)
            ? "Masukkan diskon dalam rupiah bulat dari nol hingga subtotal."
            : "";
  const blocked =
    !cart.length || !!conflict || discount > subtotal || discount < 0;
  const estimate = useMemo(
    () =>
      blocked || stale
        ? null
        : customerEstimate(cart, discount, data.settings.name, data.today),
    [blocked, stale, cart, discount, data.settings.name, data.today],
  );
  useEffect(() => {
    if (!dirty || pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const navigate = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.button !== 0
      )
        return;
      const link = (event.target as Element).closest<HTMLAnchorElement>(
        "a[href]",
      );
      if (
        !link ||
        link.target === "_blank" ||
        link.origin !== location.origin ||
        link.href === location.href ||
        link.hash
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (submitting.current) return;
      setDestination(link.pathname + link.search);
      setDiscard(true);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty, pending]);
  function add(productId: string) {
    const p = inventory.get(productId);
    if (!p) return notify("Barang sudah tidak tersedia.", true);
    const existing = cart.find((l) => l.productId === p.id);
    if ((!existing && cart.length >= 100) || (existing?.quantity ?? 0) >= 1000)
      return notify(
        "Batas nota adalah 100 baris dan 1.000 unit per baris.",
        true,
      );
    if ((existing?.quantity ?? 0) >= p.stock) {
      notify("Jumlah melebihi stok tersedia.", true);
      return;
    }
    setCart((lines) =>
      existing
        ? lines.map((l) =>
            l.productId === p.id ? { ...l, quantity: l.quantity + 1 } : l,
          )
        : [
            ...lines,
            {
              productId: p.id,
              name: p.name,
              kind: "product",
              price: p.sellPrice,
              quantity: 1,
              wage: 0,
            },
          ],
    );
    return true;
  }
  function clear() {
    checkoutDraft(user.id).write(null);
    setPending(null);
    setCart([]);
    setCustomer("");
    setPlate("");
    setNotes("");
    setDiscount(0);
    setError("");
    setRequestKey(crypto.randomUUID());
  }
  function confirm(sale: Sale, status: "PAID" | "DRAFT") {
    setPay(false);
    if (
      !matchesCheckout({ customer, plate, notes, discount, lines: cart }, sale)
    ) {
      setPending(null);
      setRequestKey(crypto.randomUUID());
      setMobileCart(true);
      setError(
        `Nota ${sale.number} sudah tersimpan dengan rincian berbeda. Draf ini tetap tersedia. Periksa kedua nota sebelum menyimpan kembali.`,
      );
      void refreshAfterSave();
      return;
    }
    clear();
    router.replace(`/kasir?nota=${sale.id}`);
    const paymentChanged =
      status === "PAID" &&
      (sale.status !== "PAID" ||
        sale.method !== method ||
        (method === "CASH" && sale.tendered !== tendered));
    notify(
      paymentChanged
        ? "Nota sudah tercatat dengan status atau pembayaran berbeda. Periksa nota sebelum menagih."
        : sale.status === "PAID"
          ? "Nota tersimpan. Stok dan kas berhasil diperbarui."
          : sale.status === "VOID"
            ? "Nota ini sudah dibatalkan."
            : hasService
              ? "Nota tersimpan. Periksa status pekerjaan di daftar nota."
              : "Draf tersimpan. Stok belum dikurangi.",
    );
    if (sale.status === "PAID") open({ kind: "receipt", sale });
    void refreshAfterSave();
  }
  async function save(status: "DRAFT" | "PAID") {
    if (submitting.current || (!pending && blocked)) return;
    setError("");
    if (!customer.trim()) {
      setError("Isi nama pelanggan atau tulis Pelanggan umum.");
      setPay(false);
      return;
    }
    if (!cart.length) {
      setError("Tambahkan barang atau jasa terlebih dahulu.");
      return;
    }
    if (discount > subtotal) {
      setError("Diskon tidak boleh melebihi subtotal.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    const payload = {
      requestKey,
      customer,
      plate,
      notes,
      discount,
      lines: cart,
      status,
      method: method as CheckoutDraft["method"],
      tendered: status === "DRAFT" ? 0 : method === "CASH" ? tendered : total,
    };
    checkoutDraft(user.id).write(payload);
    try {
      const sale = await api<Sale>(
        "sales",
        "POST",
        payload,
        AbortSignal.timeout(25000),
      );
      confirm(sale, status);
    } catch (e) {
      setPay(false);
      if (rejectedCheckout(e)) {
        setPending(null);
        setMobileCart(true);
        setError(e.message);
        if (e.status === 409)
          void refresh().catch(() =>
            notify("Muat ulang katalog saat tersambung kembali.", true),
          );
      } else setPending(status);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  if (pending)
    return (
      <section className="glass mt-6 p-5">
        <p className="small">
          {customer} · {money(total)}
        </p>
        <CheckoutCheck
          lookup={{ requestKey }}
          onConfirmed={(sale) => confirm(sale, pending)}
          busy={busy}
          onRetry={() => void save(pending)}
        />
      </section>
    );
  return (
    <>
      <div className="row mt-6 space-between flex-wrap">
        <Button
          disabled={busy}
          onClick={() =>
            dirty
              ? (setDestination("/kasir"), setDiscard(true))
              : router.push("/kasir")
          }
        >
          <ArrowLeft size={15} />
          Kembali ke daftar nota
        </Button>
        <Badge tone="info">
          {draft && dirty
            ? "Draf dipulihkan · periksa kembali"
            : "Nota baru · belum tersimpan"}
        </Badge>
      </div>
      {requested && draft && dirty && (
        <p className="data-note">
          Ada draf di tab ini. Periksa pelanggan terlebih dahulu. Pilih Tambah
          jasa jika servis ini untuk pelanggan yang sama.
        </p>
      )}
      <div className="mobile-pos-tabs tabs mt-5">
        <button
          className={!mobileCart ? "active" : ""}
          aria-pressed={!mobileCart}
          onClick={() => setMobileCart(false)}
        >
          Pilih barang
        </button>
        <button
          className={mobileCart ? "active" : ""}
          aria-pressed={mobileCart}
          onClick={() => setMobileCart(true)}
        >
          Rincian nota ({cart.length})
        </button>
      </div>
      {!mobileCart && cart.length > 0 && (
        <div className="mobile-cart-bar">
          <Button variant="primary" onClick={() => setMobileCart(true)}>
            <span>
              {cart.reduce((n, l) => n + l.quantity, 0)} item · {money(total)}
            </span>
            Lihat nota →
          </Button>
        </div>
      )}
      <div
        inert={busy}
        className={`pos-layout ${mobileCart ? "show-cart" : "show-catalog"}`}
      >
        <section className="glass catalog">
          <div className="row space-between">
            <h2 className="text-lg">Pilih barang & jasa</h2>
            <Button
              aria-keyshortcuts="F4"
              title="Tambah jasa (F4)"
              onClick={() => setService(true)}
            >
              <Wrench size={15} />
              Tambah jasa
            </Button>
          </div>
          <div className="filter-bar">
            <div className="search-box">
              <Search size={16} />
              <input
                ref={search}
                aria-keyshortcuts="F2"
                aria-label="Cari barang untuk nota"
                aria-describedby={exact ? "sku-hint" : undefined}
                placeholder="Cari barang, kode, atau rak"
                value={query}
                onKeyDown={(event) => {
                  if (
                    event.key !== "Enter" ||
                    event.repeat ||
                    event.nativeEvent.isComposing ||
                    event.altKey ||
                    event.shiftKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    !exact
                  )
                    return;
                  event.preventDefault();
                  if (add(exact.id)) {
                    setQuery("");
                    restartCatalog();
                    notify(`${exact.sku} ditambahkan ke nota.`);
                  }
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  restartCatalog();
                }}
              />
            </div>
            <select
              className="filter-control"
              aria-label="Kategori katalog"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                restartCatalog();
              }}
            >
              <option value="">Semua kategori</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          {exact && (
            <p id="sku-hint" className="small muted wrap-anywhere">
              {exact.stock > 0
                ? `Tekan Enter untuk menambah satu ${exact.unit} ${exact.name}.`
                : `Stok ${exact.name} habis.`}
            </p>
          )}
          <div
            ref={grid}
            className={`catalog-grid ${styles.catalog}`}
            role="region"
            aria-label="Katalog barang"
            tabIndex={0}
          >
            {catalog.slice(0, catalogLimit).map((p) => (
              <button
                key={p.id}
                className="catalog-item"
                disabled={p.stock === 0}
                onClick={() => add(p.id)}
                aria-label={`Tambah ${p.name} ke nota`}
              >
                <div className="row space-between">
                  <span className="product-icon">
                    <Package size={20} />
                  </span>
                  <Badge tone={p.stock <= p.minStock ? "warning" : "success"}>
                    {p.stock} {p.unit}
                  </Badge>
                </div>
                <strong>{p.name}</strong>
                <p>
                  {p.location} · {p.sku}
                </p>
                <div className="row space-between mt-auto">
                  <span className="price">{money(p.sellPrice)}</span>
                  <Plus size={16} />
                </div>
              </button>
            ))}
          </div>
          {catalog.length > catalogLimit && (
            <Button
              className="mt-3 w-full"
              onClick={() => {
                setCatalogLimit((n) => n + 30);
                requestAnimationFrame(() => {
                  const first = grid.current?.children[catalogLimit];
                  if (!(first instanceof HTMLButtonElement)) return;
                  first.scrollIntoView({ block: "nearest" });
                  if (first.disabled)
                    grid.current?.focus({ preventScroll: true });
                  else first.focus({ preventScroll: true });
                });
              }}
            >
              Tampilkan {Math.min(30, catalog.length - catalogLimit)} lagi ·{" "}
              {catalogLimit} dari {catalog.length}
            </Button>
          )}
          {!catalog.length && (
            <Empty
              title="Barang tidak ditemukan"
              text="Coba kata pencarian atau kategori lain."
            />
          )}
        </section>
        <aside className="glass cart">
          <div className="cart-heading">
            <h2 ref={cartHeading} tabIndex={-1} aria-keyshortcuts="F8">
              Rincian nota
            </h2>
            <ReceiptIcon />
          </div>
          <div className="stack">
            <Field label="Nama pelanggan">
              <input
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="Contoh: Pelanggan umum"
                maxLength={100}
              />
            </Field>
            <Field label="Nomor kendaraan (opsional)">
              <input
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder="D 1234 ABC"
                maxLength={20}
              />
            </Field>
            {registration && (
              <VehicleHistory
                key={registration}
                plate={registration}
                onName={customer.trim() ? undefined : setCustomer}
              />
            )}
            {unpaid.length > 0 && (
              <div className="small">
                <p role="status">
                  Ada {unpaid.length} nota belum lunas untuk kendaraan ini di
                  daftar terbaru.
                </p>
                <p className="muted">
                  Pembayaran nota lama tidak mengubah isi nota baru.
                </p>
                <ul className="grid max-h-56 gap-2 overflow-y-auto p-1">
                  {unpaid.map((sale) => {
                    const waiting = hasUnfinishedService(sale.lines);
                    return (
                      <li
                        key={sale.id}
                        className="row space-between flex-wrap gap-2"
                      >
                        <div className="min-w-0 wrap-anywhere">
                          <button
                            type="button"
                            className="text-link"
                            onClick={() => open({ kind: "receipt", sale })}
                          >
                            Periksa {sale.number}
                          </button>
                          <p>
                            {sale.customer} · {money(sale.total)}
                          </p>
                          <p className="muted">
                            {dateLabel(sale.createdAt)} ·{" "}
                            {waiting
                              ? "Servis belum selesai"
                              : sale.status === "COMPLETED"
                                ? "Selesai"
                                : "Draf"}
                          </p>
                        </div>
                        {!waiting && (
                          <Button
                            type="button"
                            aria-label={`Bayar nota ${sale.number}`}
                            onClick={() => open({ kind: "payment", sale })}
                          >
                            Bayar nota
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {previous && (
              <div className="small wrap-anywhere" role="status">
                Nota lunas kendaraan ini ·{" "}
                {dateLabel(previous.paidAt ?? previous.createdAt)}.{" "}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => open({ kind: "receipt", sale: previous })}
                >
                  Periksa {previous.number}
                </button>
                {!customer.trim() && previous.customer.trim() && (
                  <div>
                    <p className="muted mt-1">
                      Pastikan pelanggan hari ini sama dengan yang tertera di
                      nota.
                    </p>
                    <button
                      type="button"
                      className="text-link py-2 wrap-anywhere"
                      onClick={() => setCustomer(previous.customer)}
                    >
                      Gunakan nama {previous.customer}
                    </button>
                  </div>
                )}
              </div>
            )}
            {previous && repeat.length > 0 && (
              <details key={previous.id} className="small">
                <summary className="cursor-pointer py-2 font-semibold">
                  Beli ulang barang dari nota {previous.number}
                </summary>
                <p className="muted">
                  Pastikan kendaraannya sesuai. Tambahkan satu unit dengan harga
                  saat ini. Jasa dan diskon lama tidak disalin.
                </p>
                <ul className="grid max-h-56 gap-2 overflow-y-auto p-1">
                  {repeat.map(([id, { item, name }]) => {
                    const quantity =
                      cart.find((line) => line.productId === id)?.quantity ?? 0;
                    return (
                      <li
                        key={id}
                        className="row space-between flex-wrap gap-2"
                      >
                        <div className="min-w-0 wrap-anywhere">
                          <strong>{item?.name ?? name}</strong>
                          <p className="muted">
                            {item
                              ? `${item.sku} · ${money(item.sellPrice)} · ${quantity} di nota`
                              : "Tidak tersedia"}
                          </p>
                        </div>
                        {item && (
                          <Button
                            type="button"
                            disabled={
                              quantity >= item.stock ||
                              quantity >= 1000 ||
                              (!quantity && cart.length >= 100)
                            }
                            aria-label={`Beli ulang satu ${item.name} (${item.sku})`}
                            onClick={() => add(id)}
                          >
                            {item.stock === 0
                              ? "Stok habis"
                              : quantity >= item.stock
                                ? "Stok maksimal"
                                : "Tambah 1"}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
            {picking && (
              <details className="small">
                <summary className="cursor-pointer py-2 font-semibold">
                  Ambil {picking.products} jenis barang di {picking.racks}{" "}
                  lokasi
                </summary>
                <p
                  className="my-2 max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere"
                  tabIndex={0}
                >
                  {picking.text}
                </p>
                {stale ? (
                  <p role="status">
                    Tunggu sinkronisasi sebelum menyalin daftar.
                  </p>
                ) : (
                  <>
                    <Button
                      type="button"
                      onClick={() =>
                        copyText(
                          picking.text,
                          "Daftar pengambilan disalin tanpa harga dan data pelanggan.",
                        )
                      }
                    >
                      Salin daftar pengambilan
                    </Button>
                    <p className="muted mt-2">
                      Tanpa harga dan data pelanggan. Salin ulang jika isi nota
                      berubah.
                    </p>
                  </>
                )}
              </details>
            )}
          </div>
          <div className="cart-lines">
            {cart.length ? (
              cart.map((l, i) => (
                <div
                  className={`cart-line ${styles.line}`}
                  key={l.productId ?? `service-${i}`}
                >
                  <span
                    className="product-icon"
                    style={{
                      color: "var(--accent)",
                      background: "var(--accent-soft)",
                    }}
                  >
                    {l.kind === "product" ? (
                      <Package size={17} />
                    ) : (
                      <Wrench size={17} />
                    )}
                  </span>
                  <div className="grow min-w-0 wrap-anywhere">
                    <strong>{l.name}</strong>
                    <small>
                      {money(l.price)} / item
                      {l.kind === "service"
                        ? ` · ${data.mechanics.find((m) => m.id === l.mechanicId)?.name ?? "Montir tidak tersedia"}`
                        : ""}
                    </small>
                    {l.kind === "service" && (
                      <button
                        className={`text-link ${styles.edit}`}
                        aria-label={`Ubah jasa ${l.name}`}
                        onClick={() => {
                          setEditing(i);
                          setServiceForm({
                            name: l.name,
                            price: l.price,
                            wage: l.wage,
                            difficulty: l.difficulty ?? "Ringan",
                            mechanicId:
                              assignable.find((m) => m.id === l.mechanicId)
                                ?.id ?? "",
                          });
                          setService(true);
                        }}
                      >
                        Ubah jasa
                      </button>
                    )}
                    <div className="quantity-stepper">
                      <button
                        aria-label={`Kurangi ${l.name}`}
                        disabled={l.quantity <= 1}
                        onClick={() =>
                          setCart((a) =>
                            a.map((c, k) =>
                              k === i ? { ...c, quantity: c.quantity - 1 } : c,
                            ),
                          )
                        }
                      >
                        <Minus size={12} />
                      </button>
                      {l.productId ? (
                        <button
                          className="text-xs font-semibold underline underline-offset-2"
                          aria-label={`Ubah jumlah ${l.name}, saat ini ${l.quantity}`}
                          title="Ubah jumlah"
                          onClick={() => {
                            if (l.productId)
                              setQuantityEdit({
                                id: l.productId,
                                value: String(l.quantity),
                              });
                          }}
                        >
                          {l.quantity}
                        </button>
                      ) : (
                        <span>{l.quantity}</span>
                      )}
                      <button
                        aria-label={`Tambah jumlah ${l.name}`}
                        disabled={
                          l.quantity >= 1000 ||
                          (!!l.productId &&
                            l.quantity >=
                              (inventory.get(l.productId)?.stock ?? 0))
                        }
                        onClick={() =>
                          l.productId
                            ? add(l.productId)
                            : setCart((a) =>
                                a.map((c, k) =>
                                  k === i
                                    ? { ...c, quantity: c.quantity + 1 }
                                    : c,
                                ),
                              )
                        }
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>
                  <div className="align-right">
                    <strong>{money(l.price * l.quantity)}</strong>
                    <button
                      className="icon-button danger mt-2"
                      aria-label={`Hapus ${l.name} dari nota`}
                      style={{ width: 30, minWidth: 30, height: 30 }}
                      onClick={() =>
                        setCart((a) => a.filter((_, k) => k !== i))
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <Empty
                title="Nota masih kosong"
                text="Pilih barang dari katalog atau tambahkan jasa servis."
              />
            )}
          </div>
          <div className="cart-summary">
            <div className="row space-between">
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>
            <div className="row space-between">
              <label htmlFor="discount">Diskon (Rp)</label>
              <input
                id="discount"
                type="number"
                min="0"
                max={subtotal}
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
              />
            </div>
            <div className="row space-between grand-total">
              <span>Total</span>
              <strong>{money(total)}</strong>
            </div>
            {estimate && (
              <details className="small">
                <summary className="cursor-pointer py-2 font-semibold">
                  Estimasi biaya untuk pelanggan
                </summary>
                <p
                  className="my-2 max-h-56 overflow-auto whitespace-pre-wrap wrap-anywhere"
                  tabIndex={0}
                >
                  {estimate}
                </p>
                <Button
                  type="button"
                  onClick={() =>
                    copyText(estimate, "Estimasi disalin. Nota belum disimpan.")
                  }
                >
                  Salin estimasi
                </Button>
                <p className="muted mt-2">
                  Tanpa identitas pelanggan, catatan internal, atau ongkos
                  montir. Salin ulang setelah mengubah nota.
                </p>
              </details>
            )}
          </div>
          <Field label="Catatan (opsional)">
            <textarea
              className="mt-3"
              placeholder="Keluhan, permintaan, atau catatan tambahan"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
            />
          </Field>
          <FormError error={conflict || error} />
          {!stockError && priceError && latest && (
            <Button
              className="full mt-3"
              onClick={() => {
                setCart(
                  cart.map((line) =>
                    line === priceError
                      ? { ...line, price: latest.sellPrice, name: latest.name }
                      : line,
                  ),
                );
                setError("");
              }}
            >
              Gunakan harga terbaru
            </Button>
          )}
          <Button
            className="full mt-4"
            variant="primary"
            disabled={blocked}
            busy={busy}
            onClick={() => {
              if (!customer.trim()) {
                setError("Isi nama pelanggan terlebih dahulu.");
                return;
              }
              if (hasService) {
                void save("DRAFT");
                return;
              }
              setError("");
              setPay(true);
              setTendered(total);
            }}
          >
            <CreditCard size={17} />
            {hasService ? "Kirim pekerjaan ke montir" : "Lanjut ke pembayaran"}
          </Button>
          {!hasService && (
            <Button
              className="full mt-3"
              busy={busy}
              disabled={blocked}
              onClick={() => save("DRAFT")}
            >
              <Save size={16} />
              Simpan sebagai draf
            </Button>
          )}
          <p className="data-note mb-0">
            Stok dikurangi saat lunas. F2 cari barang · F4 tambah jasa · F8
            rincian nota.
          </p>
        </aside>
      </div>
      {quantityEdit && (
        <Modal
          title="Ubah jumlah barang"
          description={quantityItem?.name}
          onClose={() => setQuantityEdit(null)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (quantity === null) return;
              setCart((lines) =>
                lines.map((line) =>
                  line.productId === quantityEdit.id
                    ? { ...line, quantity }
                    : line,
                ),
              );
              setQuantityEdit(null);
            }}
          >
            {maxQuantity > 0 && quantityItem ? (
              <Field
                label={`Jumlah (${quantityItem.unit})`}
                hint={`Stok tersedia ${quantityItem.stock} ${quantityItem.unit}. Maksimal ${maxQuantity} per baris.`}
                error={
                  quantity !== null
                    ? ""
                    : `Masukkan angka bulat dari 1 hingga ${maxQuantity}.`
                }
              >
                <input
                  inputMode="numeric"
                  value={quantityEdit.value}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) =>
                    setQuantityEdit({
                      id: quantityEdit.id,
                      value: event.target.value,
                    })
                  }
                />
              </Field>
            ) : (
              <FormError error="Barang tidak tersedia. Hapus dari nota." />
            )}
            <div className="modal-footer">
              <Button type="button" onClick={() => setQuantityEdit(null)}>
                Batal
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={quantity === null}
              >
                Terapkan jumlah
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {service && (
        <Modal
          title={editing === null ? "Tambah jasa servis" : "Ubah jasa servis"}
          description="Tentukan pekerjaan, montir, dan ongkos dengan jelas."
          onClose={closeService}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (editing === null && cart.length >= 100)
                return notify("Satu nota dapat memuat hingga 100 baris.", true);
              if (!assignable.some((m) => m.id === serviceForm.mechanicId))
                return notify("Pilih montir aktif untuk pekerjaan ini.", true);
              if (!serviceForm.name.trim())
                return notify("Isi nama pekerjaan.", true);
              if (serviceForm.wage > serviceForm.price) {
                notify("Ongkos montir tidak boleh melebihi biaya jasa.", true);
                return;
              }
              const details = { ...serviceForm, name: serviceForm.name.trim() };
              setCart((lines) =>
                editing === null
                  ? [...lines, { ...details, kind: "service", quantity: 1 }]
                  : lines.map((line, i) =>
                      i === editing ? { ...line, ...details } : line,
                    ),
              );
              closeService();
            }}
          >
            <div className="form-grid">
              <Field label="Nama pekerjaan">
                <input
                  required
                  maxLength={120}
                  value={serviceForm.name}
                  onChange={(e) =>
                    setServiceForm((f) => ({ ...f, name: e.target.value }))
                  }
                />
              </Field>
              <Field label="Tingkat pekerjaan">
                <select
                  value={serviceForm.difficulty}
                  onChange={(e) =>
                    setServiceForm((f) => ({
                      ...f,
                      difficulty: e.target.value as typeof f.difficulty,
                    }))
                  }
                >
                  {["Ringan", "Sedang", "Berat"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field
                label="Montir bertugas"
                hint={
                  !assignable.length
                    ? "Belum ada montir aktif. Hubungi pemilik bengkel."
                    : !assignable.some((m) => m.id === serviceForm.mechanicId)
                      ? "Pilih kembali montir yang tersedia."
                      : undefined
                }
              >
                <select
                  required
                  value={serviceForm.mechanicId}
                  onChange={(e) =>
                    setServiceForm((f) => ({
                      ...f,
                      mechanicId: e.target.value,
                    }))
                  }
                >
                  <option value="">Pilih montir</option>
                  {assignable.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} - {availability(m.workload)} (
                      {m.workload.waiting} menunggu)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Biaya jasa ke pelanggan (Rp)">
                <input
                  type="number"
                  required
                  min="0"
                  max="1000000000"
                  value={serviceForm.price}
                  onChange={(e) =>
                    setServiceForm((f) => ({
                      ...f,
                      price: Number(e.target.value),
                    }))
                  }
                />
              </Field>
              <Field label="Ongkos untuk montir (Rp)">
                <input
                  type="number"
                  required
                  min="0"
                  max={serviceForm.price}
                  value={serviceForm.wage}
                  onChange={(e) =>
                    setServiceForm((f) => ({
                      ...f,
                      wage: Number(e.target.value),
                    }))
                  }
                />
              </Field>
            </div>
            {review && review.assigned > 0 && (
              <p className="data-note" role="status">
                Montir ini sudah mendapat {review.assigned} pekerjaan lain pada
                nota ini.{" "}
                {review.repeated && (
                  <strong>
                    Nama pekerjaan sama. Periksa kembali agar pelanggan tidak
                    ditagih dua kali.
                  </strong>
                )}
              </p>
            )}
            <div className="modal-footer">
              <Button type="button" onClick={closeService}>
                Kembali ke nota
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!assignable.length}
              >
                {editing === null ? <Plus size={16} /> : <Save size={16} />}
                {editing === null ? "Tambahkan jasa" : "Simpan perubahan"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {pay && (
        <Modal
          title="Pembayaran nota"
          description={`${customer} · ${cart.length} jenis barang / jasa`}
          onClose={() => !busy && setPay(false)}
        >
          <div className="form-summary mb-6">
            <span>Total tagihan</span>
            <strong>{money(total)}</strong>
          </div>
          <div inert={busy}>
            <PaymentFields
              total={total}
              method={method}
              setMethod={setMethod}
              tendered={tendered}
              setTendered={setTendered}
            />
          </div>
          <FormError error={conflict || error} />
          <div className="modal-footer">
            <Button disabled={busy} onClick={() => setPay(false)}>
              Periksa kembali
            </Button>
            <Button
              variant="primary"
              busy={busy}
              disabled={
                blocked ||
                invalidCash ||
                (method === "CASH" && tendered < total)
              }
              onClick={() => save("PAID")}
            >
              Selesaikan pembayaran
            </Button>
          </div>
        </Modal>
      )}
      {discard && (
        <Modal
          title="Buang draf nota ini?"
          description="Barang yang dipilih belum disimpan. Stok belum berubah."
          onClose={() => setDiscard(false)}
        >
          <div className="modal-footer">
            <Button onClick={() => setDiscard(false)}>Lanjutkan mengisi</Button>
            <Button
              variant="danger"
              onClick={() => {
                clear();
                setDiscard(false);
                router.push(destination);
              }}
            >
              Buang draf
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
function ReceiptIcon() {
  return <UserRound size={20} className="muted" />;
}
