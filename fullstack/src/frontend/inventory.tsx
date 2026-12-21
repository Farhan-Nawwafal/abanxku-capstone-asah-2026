"use client";
import { WindowedProducts } from "./windowed-products";
import { OtherRacks } from "./stock-other-racks";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import {
  Boxes,
  Package,
  MapPin,
  TriangleAlert,
  Search,
  SlidersHorizontal,
  ArrowLeft,
  History,
  Pencil,
  Trash2,
  ArrowRightLeft,
  PackagePlus,
  LayoutGrid,
  Copy,
} from "lucide-react";
import { useWorkshop } from "./workshop";
import { Kpi, Badge, Button, Empty, Field, Modal } from "./ui";
import { NotchedPanel } from "./notched-panel";
import { money, number } from "@/lib/format";
import { stockState } from "@/lib/business";
import { catalogMatch } from "@/lib/stock-locations";
import { restockBudget, restockEstimate } from "@/lib/workday";
import {
  catalogChecks,
  matchesCatalogCheck,
  shoppingList,
} from "@/lib/catalog-check";
const subscribe = () => () => {};

function RestockBudget({
  estimate,
}: {
  estimate: NonNullable<ReturnType<typeof restockEstimate>>;
}) {
  const [budget, setBudget] = useState("");
  const plan = restockBudget(estimate, budget);
  return (
    <details className="small">
      <summary className="cursor-pointer py-2 font-semibold">
        Cek anggaran belanja
      </summary>
      <Field
        label="Anggaran untuk daftar ini (Rp)"
        hint="Simulasi mengikuti filter barang. Buku kas dan stok tetap sama."
        error={budget && !plan ? "Masukkan rupiah bulat tanpa pemisah." : ""}
      >
        <input
          value={budget}
          inputMode="numeric"
          autoComplete="off"
          maxLength={16}
          onChange={(event) => setBudget(event.target.value)}
        />
      </Field>
      <p role="status" className="mt-2 wrap-anywhere">
        {plan &&
          (plan.remaining === 0
            ? "Anggaran pas untuk semua barang dalam daftar."
            : plan.remaining > 0
              ? `Perkiraan sisa anggaran ${money(plan.remaining)}.`
              : `Anggaran kurang ${money(-plan.remaining)} untuk seluruh daftar.`)}
        {plan &&
          plan.remaining < 0 &&
          plan.coversEmpty &&
          estimate.empty > 0 &&
          " Anggaran cukup jika mendahulukan semua barang yang habis."}
      </p>
    </details>
  );
}

export function Inventory() {
  // Keep the server-rendered catalog, but don't lose typing before hydration.
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const { data, reviewProducts, user, open, notify, syncStatus } =
    useWorkshop();
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState("");
  const [mobile, setMobile] = useState(false);
  const [filters, setFilters] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const [check, setCheck] = useState("");
  const reviewPanel = useRef<HTMLElement>(null);
  const canWrite = user.role !== "MECHANIC";
  const activeCheck = canWrite ? check : "";
  const { categories, locations, totalUnits, needsRestock } = useMemo(
    () => ({
      categories: [...new Set(data.products.map((p) => p.category))].sort(),
      locations: [...new Set(data.products.map((p) => p.location))].sort(
        new Intl.Collator("id", { numeric: true }).compare,
      ),
      totalUnits: data.products.reduce((n, p) => n + p.stock, 0),
      needsRestock: data.products.filter((p) => p.stock <= p.minStock).length,
    }),
    [data.products],
  );
  const matches = useMemo(() => {
    const match = catalogMatch(query);
    const all = data.products.filter(
      (p) =>
        match(p) &&
        (!category || p.category === category) &&
        (!location || p.location === location) &&
        matchesCatalogCheck(p, activeCheck) &&
        (!maxPrice || p.sellPrice <= Number(maxPrice)),
    );
    return {
      all,
      low: all.filter((p) => p.stock > 0 && p.stock <= p.minStock),
      empty: all.filter((p) => p.stock === 0),
    };
  }, [data.products, query, category, location, maxPrice, activeCheck]);
  const products =
    status === "empty"
      ? matches.empty
      : status === "low"
        ? matches.low
        : matches.all;
  const product = products.find((p) => p.id === selected) ?? products[0];
  const list = useMemo(
    () =>
      activeCheck === "restock" && products.length
        ? shoppingList(products)
        : null,
    [products, activeCheck],
  );
  const estimate = useMemo(
    () => (user.role === "OWNER" && list ? restockEstimate(products) : null),
    [user.role, list, products],
  );
  async function copyList() {
    if (!list?.text) return;
    try {
      await navigator.clipboard.writeText(list.text);
      notify("Daftar belanja sesuai filter disalin tanpa harga.");
    } catch {
      notify("Izinkan akses papan klip untuk menyalin daftar belanja.", true);
    }
  }
  const reset = () => {
    setMobile(false);
    setQuery("");
    setCategory("");
    setLocation("");
    setStatus("all");
    setMaxPrice("");
    setCheck("");
  };
  return (
    <>
      <div
        className="kpi-grid"
        tabIndex={0}
        aria-label="Ringkasan indikator, geser untuk melihat semua"
      >
        <Kpi
          label="Jenis sparepart"
          value={number(data.products.length)}
          caption="Barang aktif dalam katalog"
          icon={<Boxes size={16} />}
        >
          <img
            className="kpi-art"
            src="/hero-dashboard.png"
            alt=""
            width={500}
            height={500}
          />
        </Kpi>
        <Kpi
          label="Unit tersedia"
          value={number(totalUnits)}
          caption="Stok operasional saat ini"
          icon={<Package size={16} />}
        />
        <Kpi
          label="Stok perlu perhatian"
          value={needsRestock}
          caption={
            canWrite
              ? "Lihat daftar belanja semua rak"
              : "Sesuai batas minimum tiap barang"
          }
          icon={<TriangleAlert size={16} />}
          onClick={
            canWrite
              ? () => {
                  reset();
                  setCheck("restock");
                  requestAnimationFrame(() => {
                    reviewPanel.current?.focus({ preventScroll: true });
                    reviewPanel.current?.scrollIntoView({ block: "center" });
                  });
                }
              : undefined
          }
        />
        <Kpi
          label="Lokasi penyimpanan"
          value={locations.length}
          caption={
            canWrite
              ? "Peta rak dan hitung stok fisik"
              : "Rak, etalase, dan laci terdata"
          }
          icon={<MapPin size={16} />}
          onClick={() => open({ kind: "rack-map" })}
        >
          <Button className="mt-5" onClick={() => open({ kind: "rack-map" })}>
            <LayoutGrid size={15} />
            Buka peta rak
          </Button>
        </Kpi>
      </div>
      {reviewProducts.length > 0 && (
        <details className="glass p-4 mb-4">
          <summary className="cursor-pointer font-semibold">
            Barang yang perlu dikoreksi ({number(reviewProducts.length)})
          </summary>
          <p className="small muted mt-3">
            Cocokkan identitas dan harga dengan catatan pembelian. Barang dapat
            digunakan dalam nota, restok, dan laporan setelah koreksi disimpan.
          </p>
          <ul className="stack mt-3">
            {reviewProducts.map((item) => (
              <li key={item.id} className="form-summary flex-wrap">
                <span>
                  <strong>{item.name}</strong>
                  <small className="block">
                    {item.sku} · {item.location}
                  </small>
                </span>
                <div className="button-row">
                  <Button
                    aria-label={`Koreksi ${item.name} (${item.sku})`}
                    onClick={() => open({ kind: "product", product: item })}
                  >
                    <Pencil size={15} /> Koreksi barang
                  </Button>
                  {item.stock === 0 && (
                    <Button
                      aria-label={`Arsipkan ${item.name} (${item.sku})`}
                      onClick={() =>
                        open({ kind: "delete-product", product: item })
                      }
                    >
                      <Trash2 size={15} /> Arsipkan
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="filter-bar">
        <div className="filter-label">
          Filter aktif{" "}
          <span className="filter-count">
            {
              [
                query,
                category,
                location,
                status !== "all",
                maxPrice,
                activeCheck,
              ].filter(Boolean).length
            }
          </span>
        </div>
        <div className="filter-control">
          <select
            disabled={!ready}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setMobile(false);
            }}
            aria-label="Kategori barang"
          >
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="filter-control">
          <select
            disabled={!ready}
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setMobile(false);
            }}
            aria-label="Lokasi barang"
          >
            <option value="">Semua lokasi</option>
            {locations.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="search-box">
          <Search size={16} />
          <input
            disabled={!ready}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setMobile(false);
            }}
            placeholder="Cari barang, kode, atau rak"
            aria-label="Cari barang"
          />
        </div>
        <button
          className="icon-button"
          aria-label="Filter lanjutan barang"
          disabled={!ready}
          onClick={() => setFilters(true)}
        >
          <SlidersHorizontal size={17} />
        </button>
      </div>
      {activeCheck && (
        <section
          className="glass mb-4 grid gap-3 p-4"
          aria-label="Hasil pemeriksaan katalog"
          ref={reviewPanel}
          tabIndex={-1}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="small" role="status">
              {catalogChecks[activeCheck as keyof typeof catalogChecks]} ·{" "}
              {number(products.length)} jenis
            </strong>
            <Button
              onClick={() => {
                setCheck("");
                setMobile(false);
              }}
            >
              Hapus pemeriksaan
            </Button>
          </div>
          {list ? (
            <>
              <p className="small muted">
                {number(list.empty)} jenis habis di antara {number(list.racks)}{" "}
                lokasi terpilih. Target belanja satu unit di atas batas minimum.
                Periksa stok fisik sebelum memesan.
              </p>
              {user.role === "OWNER" && (
                <p className="small wrap-anywhere">
                  {estimate ? (
                    <>
                      Perkiraan belanja <strong>{money(estimate.total)}</strong>
                      {estimate.empty > 0 &&
                        estimate.empty < estimate.total && (
                          <>
                            , termasuk <strong>{money(estimate.empty)}</strong>{" "}
                            untuk barang habis
                          </>
                        )}
                      . Berdasarkan harga beli tercatat. Salinan daftar tetap
                      tanpa harga.
                    </>
                  ) : (
                    "Perkiraan belum tersedia. Periksa harga beli dan jumlah barang."
                  )}
                </p>
              )}
              {estimate && <RestockBudget estimate={estimate} />}
              <details className="small">
                <summary className="cursor-pointer py-2 font-semibold">
                  Lihat daftar belanja per rak
                </summary>
                <p
                  className="mb-3 max-h-64 overflow-auto whitespace-pre-wrap wrap-anywhere"
                  tabIndex={0}
                >
                  {list.text}
                </p>
                {syncStatus === "Luring" ||
                syncStatus === "Data belum diperbarui" ? (
                  <p role="status">
                    Tunggu sinkronisasi sebelum menyalin daftar belanja.
                  </p>
                ) : (
                  <Button onClick={copyList}>
                    <Copy size={15} aria-hidden /> Salin daftar belanja
                  </Button>
                )}
              </details>
            </>
          ) : activeCheck !== "restock" && product ? (
            <p className="small muted">
              {product.sku} · Beli {money(product.buyPrice)} · Jual{" "}
              {money(product.sellPrice)}. Cocokkan harga per {product.unit}{" "}
              dengan bukti pembelian sebelum mengubahnya.
            </p>
          ) : null}
        </section>
      )}
      <NotchedPanel>
        <div className="panel-topline">
          <h2>
            Daftar sparepart{" "}
            <span className="text-white/50 ml-2">{products.length}</span>
          </h2>
          <div className="tabs" aria-label="Kondisi stok">
            {(
              [
                ["all", "Semua barang"],
                ["low", "Menipis"],
                ["empty", "Habis"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                className={status === id ? "active" : ""}
                aria-pressed={status === id}
                onClick={() => {
                  setStatus(id);
                  setMobile(false);
                }}
              >
                {label}
                <span className="tab-count">{matches[id].length}</span>
              </button>
            ))}
          </div>
          <Boxes size={18} className="text-white/50 hidden sm:block" />
        </div>
        {product ? (
          <div className={`master-detail ${mobile ? "has-selection" : ""}`}>
            <WindowedProducts
              items={products}
              key={JSON.stringify([
                query,
                category,
                location,
                status,
                maxPrice,
                activeCheck,
              ])}
            >
              {(p) => (
                <button
                  key={p.id}
                  className={`master-row ${product.id === p.id ? "active" : ""}`}
                  onClick={() => {
                    setSelected(p.id);
                    setMobile(true);
                  }}
                >
                  <span className="product-icon">
                    <Package size={18} />
                  </span>
                  <span className="grow">
                    <strong>{p.name}</strong>
                    <small>
                      {p.sku} · {p.location}
                    </small>
                  </span>
                  <Badge
                    tone={
                      p.stock === 0
                        ? "danger"
                        : p.stock <= p.minStock
                          ? "warning"
                          : "success"
                    }
                  >
                    {p.stock} {p.unit}
                  </Badge>
                </button>
              )}
            </WindowedProducts>
            <article className="violet-panel detail-panel">
              <button
                className="mobile-detail-back"
                onClick={() => setMobile(false)}
              >
                <ArrowLeft size={14} />
                Kembali ke daftar barang
              </button>
              <div className="detail-top">
                <div>
                  <span className="eyebrow">
                    {product.sku} · {product.category}
                  </span>
                  <h2>{product.name}</h2>
                  <Badge tone="inverse">
                    {stockState(product.stock, product.minStock)}
                  </Badge>
                </div>
                <span
                  className="product-icon"
                  style={{ width: 64, height: 64 }}
                >
                  <Package size={32} />
                </span>
              </div>
              <div className="detail-cards">
                <div className="detail-card">
                  <strong>{money(product.sellPrice)}</strong>
                  <small>Harga jual / {product.unit}</small>
                </div>
                <div className="detail-card">
                  <strong>
                    {product.stock} {product.unit}
                  </strong>
                  <small>Stok tersedia</small>
                </div>
                <div className="detail-card">
                  <strong>
                    {product.minStock} {product.unit}
                  </strong>
                  <small>Batas minimum</small>
                </div>
              </div>
              <div className="location-card">
                <div>
                  <span className="eyebrow">TEMUKAN BARANG DI</span>
                  <strong className="block mt-2">{product.location}</strong>
                </div>
                <MapPin size={34} className="text-white/70" />
              </div>
              <OtherRacks
                key={product.id}
                products={data.products}
                selection={product}
                currentId={product.id}
              />
              <div className="button-row mb-6">
                <Button
                  variant="ghost"
                  onClick={() => open({ kind: "history", product })}
                >
                  <History size={15} />
                  Riwayat stok
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => open({ kind: "rack-map", product })}
                >
                  <LayoutGrid size={15} />
                  Lihat peta rak
                </Button>
              </div>
              <div className="detail-bottom">
                <div className="detail-total">
                  <small>
                    {user.role === "MECHANIC"
                      ? "Kategori"
                      : "Nilai stok (harga beli)"}
                  </small>
                  <strong>
                    {user.role === "MECHANIC"
                      ? product.category
                      : money(product.buyPrice * product.stock)}
                  </strong>
                </div>
                {canWrite && (
                  <div className="button-row">
                    <button
                      className="icon-button"
                      aria-label="Ubah barang"
                      title="Ubah barang"
                      onClick={() => open({ kind: "product", product })}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="Pindahkan barang"
                      title="Pindahkan barang"
                      onClick={() => open({ kind: "move", product })}
                    >
                      <ArrowRightLeft size={15} />
                    </button>
                    {user.role === "OWNER" && (
                      <button
                        className="icon-button"
                        aria-label="Arsipkan barang"
                        title="Arsipkan barang"
                        onClick={() =>
                          open({ kind: "delete-product", product })
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                    <Button
                      variant="light"
                      onClick={() => open({ kind: "receive", product })}
                    >
                      <PackagePlus size={16} />
                      Barang masuk
                    </Button>
                  </div>
                )}
              </div>
            </article>
          </div>
        ) : (
          <div className="panel-empty">
            <Empty
              title="Barang belum ditemukan"
              text="Coba nama lain atau atur ulang filter untuk melihat seluruh katalog."
              action={
                <Button variant="primary" onClick={reset}>
                  Atur ulang filter
                </Button>
              }
            />
          </div>
        )}
      </NotchedPanel>
      {filters && (
        <Modal
          title="Filter lanjutan"
          description="Persempit pencarian untuk menemukan barang lebih cepat."
          onClose={() => setFilters(false)}
        >
          <div className="stack">
            {canWrite && (
              <Field
                label="Pemeriksaan katalog"
                hint="Pilih daftar belanja lintas rak atau periksa selisih harga."
              >
                <select
                  value={check}
                  onChange={(e) => setCheck(e.target.value)}
                >
                  <option value="">Tanpa pemeriksaan tambahan</option>
                  {Object.entries(catalogChecks).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Harga jual maksimum (Rp)">
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Tanpa batas harga"
              />
            </Field>
            <Field label="Kondisi stok">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="all">Semua kondisi</option>
                <option value="low">Stok menipis</option>
                <option value="empty">Stok habis</option>
              </select>
            </Field>
          </div>
          <div className="modal-footer">
            <Button onClick={reset}>Atur ulang filter</Button>
            <Button
              variant="primary"
              onClick={() => {
                setFilters(false);
                setMobile(false);
              }}
            >
              Tampilkan {products.length} barang
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
