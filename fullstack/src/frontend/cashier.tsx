"use client";
import { useEffect, useRef, useState } from "react";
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
import { availability } from "@/lib/service-work";
import { useWorkshop } from "./workshop";
import { InvoiceList, OperatingKpis } from "./overview";
import { Button, Field, Modal, FormError, Badge, Empty } from "./ui";
import { money } from "@/lib/format";
import { api } from "@/lib/client";
import type { CartLine, Sale } from "@/lib/types";
import { PaymentFields } from "./workshop-modals";
export function Cashier() {
  const params = useSearchParams();
  const router = useRouter();
  const creating = params.get("buat") === "1";
  const { data, open, refreshAfterSave, notify } = useWorkshop();
  const [cart, setCart] = useState<CartLine[]>(() =>
    (params.get("bundle") ?? "")
      .split(",")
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
  const [customer, setCustomer] = useState("");
  const [plate, setPlate] = useState("");
  const [notes, setNotes] = useState("");
  const [discount, setDiscount] = useState(0);
  const assignable = data.mechanics
    .filter((m) => m.active)
    .sort((a, b) => {
      const load = (m: typeof a) =>
        m.workload.waiting + m.workload.working + m.workload.finishing;
      return (
        Number(load(a) > 0) - Number(load(b) > 0) ||
        load(a) - load(b) ||
        b.workload.finishing - a.workload.finishing ||
        a.name.localeCompare(b.name, "id")
      );
    });
  const hasService = cart.some((line) => line.kind === "service");
  const [service, setService] = useState(false);
  const [serviceForm, setServiceForm] = useState({
    name: "Servis ringan",
    price: 50000,
    mechanicId: assignable[0]?.id ?? "",
    wage: 25000,
    difficulty: "Ringan" as "Ringan" | "Sedang" | "Berat",
  });
  const [pay, setPay] = useState(false);
  const [mobileCart, setMobileCart] = useState(false);
  const cartHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mobileCart) cartHeading.current?.focus();
  }, [mobileCart]);
  const [discard, setDiscard] = useState(false);
  const [destination, setDestination] = useState("/kasir");
  const [method, setMethod] = useState("CASH");
  const [tendered, setTendered] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const subtotal = cart.reduce((n, l) => n + l.price * l.quantity, 0);
  const total = Math.max(0, subtotal - discount);
  const catalog = data.products.filter(
    (p) =>
      (!category || p.category === category) &&
      `${p.name} ${p.sku} ${p.location}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const stockError = cart.find(
    (l) =>
      l.productId &&
      l.quantity >
        (data.products.find((p) => p.id === l.productId)?.stock ?? 0),
  );
  useEffect(() => {
    if (!creating || !cart.length) return;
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
      setDestination(link.pathname + link.search);
      setDiscard(true);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", navigate, true);
    };
  }, [creating, cart.length]);
  function add(productId: string) {
    const p = data.products.find((p) => p.id === productId)!;
    const existing = cart.find((l) => l.productId === p.id);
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
  }
  function clear() {
    setCart([]);
    setCustomer("");
    setPlate("");
    setNotes("");
    setDiscount(0);
    setError("");
    setRequestKey(crypto.randomUUID());
  }
  async function save(status: "DRAFT" | "PAID") {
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
    setBusy(true);
    try {
      const sale = await api<Sale>("sales", "POST", {
        requestKey,
        customer,
        plate,
        notes,
        discount,
        lines: cart,
        status,
        method,
        tendered,
      });
      setPay(false);
      clear();
      router.replace(`/kasir?nota=${sale.id}`);
      notify(
        status === "PAID"
          ? "Nota tersimpan. Stok dan kas berhasil diperbarui."
          : hasService
            ? "Nota tersimpan. Pekerjaan sudah masuk ke antrean montir."
            : "Draf tersimpan. Stok belum dikurangi.",
      );
      if (status === "PAID") open({ kind: "receipt", sale });
      await refreshAfterSave();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!creating)
    return (
      <>
        <OperatingKpis />
        <InvoiceList />
      </>
    );
  return (
    <>
      <div className="row mt-6 space-between flex-wrap">
        <Button
          onClick={() =>
            cart.length
              ? (setDestination("/kasir"), setDiscard(true))
              : router.push("/kasir")
          }
        >
          <ArrowLeft size={15} />
          Kembali ke daftar nota
        </Button>
        <Badge tone="info">Nota baru · belum tersimpan</Badge>
      </div>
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
        className={`pos-layout ${mobileCart ? "show-cart" : "show-catalog"}`}
      >
        <section className="glass catalog">
          <div className="row space-between">
            <h2 className="text-lg">Pilih barang & jasa</h2>
            <Button onClick={() => setService(true)}>
              <Wrench size={15} />
              Tambah jasa
            </Button>
          </div>
          <div className="filter-bar">
            <div className="search-box">
              <Search size={16} />
              <input
                aria-label="Cari barang untuk nota"
                placeholder="Cari barang, kode, atau rak"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              className="filter-control"
              aria-label="Kategori katalog"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Semua kategori</option>
              {[...new Set(data.products.map((p) => p.category))]
                .sort()
                .map((c) => (
                  <option key={c}>{c}</option>
                ))}
            </select>
          </div>
          <div
            className="catalog-grid"
            role="region"
            aria-label="Katalog barang"
            tabIndex={0}
          >
            {catalog.slice(0, 30).map((p) => (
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
          {catalog.length > 30 && (
            <p className="data-note">
              Menampilkan 30 hasil. Gunakan pencarian untuk menemukan barang
              tertentu.
            </p>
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
            <h2 ref={cartHeading} tabIndex={-1}>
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
          </div>
          <div className="cart-lines">
            {cart.length ? (
              cart.map((l, i) => (
                <div className="cart-line" key={l.productId ?? `service-${i}`}>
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
                  <div className="grow">
                    <strong>{l.name}</strong>
                    <small>
                      {money(l.price)} / item
                      {l.kind === "service"
                        ? ` · ${data.mechanics.find((m) => m.id === l.mechanicId)?.name}`
                        : ""}
                    </small>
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
                      <span>{l.quantity}</span>
                      <button
                        aria-label={`Tambah jumlah ${l.name}`}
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
          <FormError
            error={
              error ||
              (stockError ? `Stok ${stockError.name} tidak cukup.` : "")
            }
          />
          <Button
            className="full mt-4"
            variant="primary"
            disabled={!cart.length || !!stockError || discount > subtotal}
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
              disabled={!cart.length || discount > subtotal}
              onClick={() => save("DRAFT")}
            >
              <Save size={16} />
              Simpan sebagai draf
            </Button>
          )}
          <p className="data-note mb-0">
            Stok dikurangi saat pembayaran selesai. Harga barang diverifikasi
            kembali oleh server.
          </p>
        </aside>
      </div>
      {service && (
        <Modal
          title="Tambah jasa servis"
          description="Tentukan pekerjaan, montir, dan ongkos dengan jelas."
          onClose={() => setService(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (serviceForm.wage > serviceForm.price) {
                notify("Ongkos montir tidak boleh melebihi biaya jasa.", true);
                return;
              }
              setCart((a) => [
                ...a,
                { ...serviceForm, kind: "service", quantity: 1 },
              ]);
              setService(false);
            }}
          >
            <div className="form-grid">
              <Field label="Nama pekerjaan">
                <input
                  required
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
              <Field label="Montir bertugas">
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
            <div className="modal-footer">
              <Button type="button" onClick={() => setService(false)}>
                Kembali ke nota
              </Button>
              <Button type="submit" variant="primary">
                <Plus size={16} />
                Tambahkan jasa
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
          <PaymentFields
            total={total}
            method={method}
            setMethod={setMethod}
            tendered={tendered}
            setTendered={setTendered}
          />
          <FormError error={error} />
          <div className="modal-footer">
            <Button disabled={busy} onClick={() => setPay(false)}>
              Periksa kembali
            </Button>
            <Button
              variant="primary"
              busy={busy}
              disabled={method === "CASH" && tendered < total}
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
