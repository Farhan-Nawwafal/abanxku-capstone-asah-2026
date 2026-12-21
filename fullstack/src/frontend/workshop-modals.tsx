"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Banknote,
  CreditCard,
  QrCode,
  MapPin,
  ArrowRight,
  History,
  CircleStop,
  Send,
  Sparkles,
  Printer,
  Check,
  Clock3,
  Ban,
  Download,
  ShieldCheck,
  Info,
} from "lucide-react";
import { useWorkshop, type ModalRequest } from "./workshop";
import { ProductModal } from "./product-modal";
import { RackMap } from "./rack-map";
import { AssistantHistory, GuideText } from "./assistant-history";
import { productSuggestions } from "@/lib/stock-locations";
import { CashCloseReview } from "./operations-review";
import { PaymentCheck } from "./checkout-check";
import { cashLimit, tenderChoices, validCash } from "@/lib/cash-tools";
import paymentStyles from "./workshop-handoff.module.css";
import { pendingPayment, rejectedCheckout } from "@/lib/checkout-storage";
import { AppError } from "@/lib/errors";
import { ProductNumberField } from "./product-number-field";
import { CatalogPriceWarning } from "./catalog-price-warning";
import {
  receiptPriceReview,
  PriceReviewRequired,
  type PriceReview,
} from "@/lib/catalog-price-review";
import { StockAttention } from "./stock-attention";
import {
  DateInput,
  Modal,
  Button,
  CompactIconButton,
  Field,
  FormError,
  Badge,
  Pagination,
} from "./ui";
import { assistantPrompts, type ModelOutput } from "@/lib/model-contract";
import { api } from "@/lib/client";
import {
  MAX_PRODUCT_PRICE,
  MIN_PRODUCT_PRICE,
  movementSchema,
  productLimits,
} from "@/lib/schemas";
import { money, dateLabel, timeLabel } from "@/lib/format";
import { useQuery } from "./use-query";
import { cycleLabels, type PayCycle } from "@/lib/payroll";
import type { payrollQuote } from "@/backend/payroll-query";
import type { stockHistory } from "@/backend/history";
import type { Product, Sale, Mechanic, Serialized } from "@/lib/types";

function ActionForm({
  children,
  action,
  label = "Simpan",
  danger = false,
  disabled = false,
  review,
}: {
  children: ReactNode;
  action: (form: FormData, submission: FormData) => Promise<unknown>;
  label?: string;
  danger?: boolean;
  disabled?: boolean;
  review?: (form: FormData) => ReactNode;
}) {
  const { close, refreshAfterSave, notify } = useWorkshop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reviewed, setReviewed] = useState<FormData | null>(null);
  const submitting = useRef(false);
  const formElement = useRef<HTMLFormElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (reviewed) reviewHeading.current?.focus();
  }, [reviewed]);
  return (
    <form
      ref={formElement}
      onSubmit={async (e) => {
        e.preventDefault();
        if (submitting.current || disabled) return;
        const submission = new FormData(e.currentTarget);
        const form = reviewed ?? submission;
        setError("");
        if (review && !reviewed) {
          setReviewed(form);
          return;
        }
        submitting.current = true;
        setBusy(true);
        try {
          await action(form, submission);
          notify("Perubahan berhasil disimpan.");
          close();
          await refreshAfterSave();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          submitting.current = false;
          setBusy(false);
        }
      }}
    >
      {review ? <div hidden={!!reviewed}>{children}</div> : children}
      {reviewed && review && (
        <>
          <h3
            tabIndex={-1}
            ref={reviewHeading}
            className="product-review-heading"
          >
            Periksa penerimaan barang
          </h3>
          {review(reviewed)}
        </>
      )}
      <FormError error={error} />
      <div className="modal-footer">
        <Button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!reviewed) {
              close();
              return;
            }
            setReviewed(null);
            setError("");
            requestAnimationFrame(() =>
              formElement.current
                ?.querySelector<HTMLButtonElement>('button[type="submit"]')
                ?.focus(),
            );
          }}
        >
          {reviewed ? "Kembali mengubah" : "Batal"}
        </Button>
        <Button
          type="submit"
          busy={busy}
          disabled={disabled}
          variant={danger ? "danger" : "primary"}
        >
          {review && !reviewed ? "Periksa penerimaan" : label}
        </Button>
      </div>
    </form>
  );
}
const values = (form: FormData) => Object.fromEntries(form.entries());
export function BusinessModals({ request }: { request: ModalRequest }) {
  const { data, user, close, refresh, notify } = useWorkshop();
  const { kind, product, sale, mechanic } = request;
  if (kind === "product")
    return <ProductModal key={product?.id ?? "new"} product={product} />;
  if (kind === "receive" && product)
    return (
      <Modal
        title="Catat barang masuk"
        description={`${product.name} · ${product.sku}`}
        onClose={close}
      >
        <ReceiveForm product={product} />
      </Modal>
    );
  if (kind === "move" && product)
    return (
      <Modal
        title="Pindahkan lokasi barang"
        description="Pemindahan mengubah lokasi, tanpa mengubah jumlah stok."
        onClose={close}
      >
        <ActionForm
          label="Simpan lokasi baru"
          action={(f) =>
            api(`products/${product.id}/move`, "POST", {
              ...values(f),
              expectedUpdatedAt: product.updatedAt,
            })
          }
        >
          <div className="info-box mb-5">
            <MapPin size={18} />
            <p>
              <strong>{product.name}</strong>
              <br />
              Lokasi saat ini: {product.location}
            </p>
          </div>
          <Field label="Lokasi tujuan">
            <input
              required
              name="location"
              list="locations"
              placeholder="Contoh: Rak A-2"
              maxLength={60}
            />
            <datalist id="locations">
              {[...new Set(data.products.map((p) => p.location))]
                .sort()
                .map((x) => (
                  <option key={x}>{x}</option>
                ))}
            </datalist>
          </Field>
        </ActionForm>
      </Modal>
    );
  if (kind === "delete-product" && product)
    return (
      <Modal
        title="Arsipkan barang ini?"
        description="Riwayat transaksi tetap disimpan. Barang yang diarsipkan tidak tampil di katalog."
        onClose={close}
      >
        {product.stock > 0 ? (
          <>
            <div className="info-box warning">
              <Info size={18} />
              <p>
                {product.name} masih memiliki {product.stock} {product.unit}.
                Barang hanya dapat diarsipkan setelah stok habis.
              </p>
            </div>
            <div className="modal-footer">
              <Button variant="primary" onClick={close}>
                Kembali ke barang
              </Button>
            </div>
          </>
        ) : (
          <ActionForm
            label="Arsipkan barang"
            danger
            action={() => api(`products/${product.id}`, "DELETE")}
          >
            <p className="small">
              <strong>{product.name}</strong>
              <br />
              Kode: {product.sku}
            </p>
          </ActionForm>
        )}
      </Modal>
    );
  if (kind === "history" && product)
    return (
      <Modal
        title="Riwayat pergerakan stok"
        description={`${product.name} · 20 perubahan terakhir`}
        onClose={close}
      >
        <StockHistory product={product} />
      </Modal>
    );
  if (kind === "rack-map")
    return (
      <Modal
        title="Peta lokasi penyimpanan"
        description="Pilih lokasi untuk melihat isinya atau saring barang yang perlu dicek di rak."
        wide
        onClose={close}
      >
        <RackMap
          initial={request.location ?? product?.location}
          itemId={product?.id}
        />
      </Modal>
    );
  if (kind === "mechanic" && user.role === "OWNER")
    return (
      <Modal
        title={mechanic ? "Ubah profil montir" : "Tambah montir"}
        description="Atur identitas, siklus pembayaran, dan minimum ongkos yang disepakati."
        onClose={close}
      >
        <MechanicForm mechanic={mechanic} />
      </Modal>
    );
  if (kind === "wage" && mechanic && user.role === "OWNER")
    return (
      <Modal
        title="Bayar ongkos montir"
        description={mechanic.name}
        onClose={close}
      >
        <WageForm mechanic={mechanic} initialDate={request.date} />
      </Modal>
    );
  if (kind === "cash")
    return (
      <Modal
        title="Catat transaksi kas"
        description="Penjualan, pembelian stok, dan ongkos montir dicatat otomatis dari modulnya."
        onClose={close}
      >
        <ActionForm
          label="Simpan transaksi"
          action={(f) => api("cash", "POST", values(f))}
        >
          <div className="form-grid">
            <Field label="Jenis transaksi">
              <select name="kind">
                <option value="EXPENSE">Pengeluaran</option>
                <option value="INCOME">Pemasukan lain</option>
              </select>
            </Field>
            <Field label="Tanggal">
              <DateInput
                name="date"
                required
                defaultValue={data.today}
                max={data.today}
              />
            </Field>
            <Field label="Kategori">
              <select name="category">
                {[
                  "Operasional",
                  "Listrik",
                  "Air",
                  "Sewa",
                  "Peralatan",
                  "Modal masuk",
                  "Lainnya",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Metode">
              <select name="method">
                <option value="CASH">Tunai</option>
                <option value="TRANSFER">Transfer</option>
                <option value="QRIS">QRIS (pencatatan)</option>
              </select>
            </Field>
            <Field label="Nominal (Rp)">
              <input
                name="amount"
                type="number"
                min="1"
                max="1000000000"
                required
                placeholder="0"
              />
            </Field>
            <div className="field-full">
              <Field label="Keterangan">
                <textarea
                  name="description"
                  required
                  placeholder="Jelaskan keperluan transaksi"
                  maxLength={300}
                />
              </Field>
            </div>
          </div>
        </ActionForm>
      </Modal>
    );
  if (kind === "close-cash") {
    const expected = data.cashSummary.cashBalance;
    return (
      <Modal
        title="Tutup kas hari ini"
        description="Cocokkan saldo tunai tercatat dengan uang fisik di kas."
        onClose={close}
      >
        <ActionForm
          label="Konfirmasi tutup kas"
          action={async (f) => {
            try {
              await api("cash/close", "POST", { ...values(f), date: data.today });
            } catch (error) {
              if (error instanceof AppError && error.status === 409)
                void refresh().catch(() =>
                  notify("Muat ulang daftar kas saat tersambung kembali.", true),
                );
              throw error;
            }
          }}
        >
          <div className="form-summary mb-5">
            <span>Saldo tunai tercatat</span>
            <strong>{money(expected)}</strong>
          </div>
          <div className="stack">
            <CashCloseReview date={data.today} balance={expected} />
            <Field label="Catatan selisih / penutupan">
              <textarea
                name="notes"
                required
                placeholder="Jelaskan bila ada perbedaan saldo"
                maxLength={500}
              />
            </Field>
            <div className="info-box warning">
              <ShieldCheck size={18} />
              <p>
                Setelah ditutup, transaksi yang memengaruhi kas tanggal ini akan
                ditolak. Tutup kas setelah seluruh pembayaran hari ini selesai.
              </p>
            </div>
          </div>
        </ActionForm>
      </Modal>
    );
  }
  if (kind === "export")
    return (
      <Modal
        title="Unduh laporan kas"
        description="PDF siap cetak, spreadsheet Excel, atau CSV sesuai filter laporan."
        onClose={close}
      >
        <ExportForm filters={request.filters} />
      </Modal>
    );
  if (kind === "complete" && sale)
    return (
      <Modal
        title="Tandai pekerjaan selesai?"
        description="Nota tetap menunggu pembayaran. Stok dan kas diperbarui saat pelunasan."
        onClose={close}
      >
        <ActionForm
          label="Pekerjaan sudah selesai"
          action={() => api(`sales/${sale.id}/complete`, "POST", {})}
        >
          <div className="form-summary">
            <span>{sale.customer}</span>
            <strong>{money(sale.total)}</strong>
          </div>
        </ActionForm>
      </Modal>
    );
  if (kind === "payment" && sale)
    return <ExistingPayment key={sale.id} sale={sale} />;
  if (kind === "discard" && sale)
    return (
      <Modal
        title="Batalkan draf nota?"
        description="Draf yang dibatalkan tetap tersimpan sebagai riwayat. Stok tidak berubah."
        onClose={close}
      >
        <ActionForm
          label="Batalkan draf"
          danger
          action={() => api(`sales/${sale.id}`, "DELETE")}
        >
          <div className="form-summary">
            <span>{sale.customer}</span>
            <strong>{money(sale.total)}</strong>
          </div>
        </ActionForm>
      </Modal>
    );
  if (kind === "receipt" && sale)
    return (
      <Modal
        title="Nota transaksi"
        description={
          sale.status === "PAID"
            ? "Pembayaran berhasil. Nota dapat dicetak melalui peramban."
            : sale.status === "VOID"
              ? "Nota ini telah dibatalkan."
              : "Pembayaran untuk nota ini belum diterima."
        }
        onClose={close}
      >
        <Receipt sale={sale} />
        <div className="modal-footer">
          <Button onClick={close}>Tutup nota</Button>
          <Button variant="primary" onClick={() => window.print()}>
            <Printer size={16} />
            Cetak / simpan PDF
          </Button>
        </div>
      </Modal>
    );
  return null;
}
function ReceiveForm({ product }: { product: Product }) {
  const { data } = useWorkshop();
  const [qty, setQty] = useState("1");
  const [cost, setCost] = useState(String(product.buyPrice));
  const receiptKey = useRef<string | undefined>(undefined);
  const [serverReview, setServerReview] = useState<PriceReview>();
  const quantity = Number(qty);
  const unitCost = Number(cost);
  const valid =
    /^\d+$/.test(qty) &&
    quantity >= 1 &&
    quantity <= 100_000 &&
    /^\d+$/.test(cost) &&
    unitCost >= MIN_PRODUCT_PRICE &&
    unitCost <= MAX_PRODUCT_PRICE;
  const purchaseTotal = quantity * unitCost;
  const limitError =
    valid && purchaseTotal > 1_000_000_000
      ? "Total pembelian dalam satu penerimaan paling banyak Rp1.000.000.000."
      : valid && product.stock + quantity > productLimits.initialStock
        ? "Stok setelah penerimaan melebihi batas 1.000.000 unit."
        : "";
  return (
    <ActionForm
      label="Catat barang masuk"
      disabled={!!limitError}
      action={async (form, submission) => {
        const data = movementSchema.parse(values(form));
        receiptKey.current ??= crypto.randomUUID();
        try {
          return await api(`products/${product.id}/receive`, "POST", {
            ...data,
            requestKey: receiptKey.current,
            priceConfirmation: submission.get("priceConfirmation") ?? undefined,
          });
        } catch (error) {
          if (error instanceof PriceReviewRequired)
            setServerReview(error.review);
          throw error;
        }
      }}
      review={(form) => (
        <>
          <dl className="product-review">
            {[
              ["Barang", `${product.sku} · ${product.name}`],
              [
                "Jumlah diterima",
                `${quantity.toLocaleString("id-ID")} ${product.unit}`,
              ],
              ["Harga beli per unit", money(unitCost)],
              ["Total pembelian", money(purchaseTotal)],
              ["Supplier", String(form.get("supplier") ?? "").trim()],
              ["Tanggal pembelian", dateLabel(String(form.get("date")))],
              [
                "Catatan penerimaan",
                String(form.get("note") ?? "").trim() || "Tidak ada",
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <CatalogPriceWarning
            review={serverReview ?? receiptPriceReview(product, unitCost)}
          />
        </>
      )}
    >
      <div className="form-grid">
        <ProductNumberField
          name="quantity"
          label="Jumlah diterima"
          min={1}
          max={100000}
          value={qty}
          onChange={setQty}
        />
        <ProductNumberField
          name="cost"
          label="Harga beli per unit (Rp)"
          currency
          min={MIN_PRODUCT_PRICE}
          max={MAX_PRODUCT_PRICE}
          hint={`Mulai ${money(MIN_PRODUCT_PRICE)} hingga ${money(MAX_PRODUCT_PRICE)} per unit.`}
          value={cost}
          onChange={(value) => {
            setServerReview(undefined);
            setCost(value);
          }}
        />
        <div className="field-full">
          <Field label="Supplier">
            <input
              name="supplier"
              required
              pattern={".*\\S.*"}
              title="Masukkan nama supplier."
              maxLength={120}
              placeholder="Nama supplier"
            />
          </Field>
        </div>
        <Field label="Tanggal pembelian">
          <DateInput
            name="date"
            required
            defaultValue={data.today}
            max={data.today}
          />
        </Field>
        <div className="field-full">
          <Field label="Catatan penerimaan (opsional)">
            <textarea
              name="note"
              maxLength={300}
              placeholder="Nomor nota pembelian atau catatan barang"
            />
          </Field>
        </div>
      </div>
      {valid && (
        <div className="form-summary">
          <span>
            Stok: {product.stock}{" "}
            <ArrowRight className="inline mx-2" size={13} />
            {product.stock + quantity}
            <small className="block">Biaya otomatis masuk buku kas</small>
          </span>
          <strong>{money(purchaseTotal)}</strong>
        </div>
      )}
      <FormError error={limitError} />
    </ActionForm>
  );
}
function StockHistory({ product }: { product: Product }) {
  const { revision } = useWorkshop();
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const result = useQuery<Serialized<Awaited<ReturnType<typeof stockHistory>>>>(
    `products/${product.id}/history?kind=${filter}&page=${page}`,
    revision,
  );
  const movements = result.data?.items ?? [];
  return (
    <>
      <div className="tabs mb-6">
        {[
          ["all", "Semua"],
          ["IN", "Masuk"],
          ["OUT", "Keluar"],
          ["MOVE", "Pindah"],
          ["INITIAL", "Awal"],
        ].map(([id, label]) => (
          <button
            type="button"
            aria-pressed={filter === id}
            className={filter === id ? "active" : ""}
            key={id}
            onClick={() => {
              setFilter(id);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <FormError error={result.error ?? ""} />
      {result.loading && (
        <p role="status" className="small muted">
          Memuat riwayat stok…
        </p>
      )}
      <div className="timeline-list">
        {movements.map((m) => (
          <div className="timeline-entry" key={m.id}>
            <div className="row space-between">
              <strong>
                {m.kind === "MOVE"
                  ? "Pindah lokasi"
                  : m.kind === "INITIAL"
                    ? "Stok awal"
                    : m.quantity > 0
                      ? "Barang masuk"
                      : "Barang keluar"}
              </strong>
              <span className="history-amount">
                {m.quantity > 0 ? "+" : ""}
                {m.quantity}
              </span>
            </div>
            <p>{m.note}</p>
            {m.purchaseDate && m.unitCost != null && (
              <p className="small">
                Pembelian {dateLabel(m.purchaseDate)} · {money(m.unitCost)} per
                unit · Total {money(m.quantity * m.unitCost)}
              </p>
            )}
            <small>
              {dateLabel(m.createdAt)} · {timeLabel(m.createdAt)} · Saldo{" "}
              {m.stockAfter}
            </small>
          </div>
        ))}
        {!result.loading && !result.error && !movements.length && (
          <p className="small muted">Belum ada pergerakan pada filter ini.</p>
        )}
      </div>
      <Pagination
        page={result.data?.page ?? 1}
        pages={result.data?.pages ?? 1}
        count={result.data?.count ?? 0}
        onChange={setPage}
        disabled={result.loading}
      />
    </>
  );
}
function MechanicForm({ mechanic }: { mechanic?: Mechanic }) {
  const [cycle, setCycle] = useState<PayCycle>(mechanic?.payCycle ?? "DAILY");
  const [deleting, setDeleting] = useState(false);
  if (mechanic && deleting)
    return (
      <ActionForm
        label="Ya, hapus profil"
        danger
        action={() => api("mechanics/" + mechanic.id, "DELETE")}
      >
        <p>
          Hapus profil {mechanic.name}? Profil harus bebas dari akun, pekerjaan,
          dan pembayaran ongkos. Untuk menyimpan riwayatnya, gunakan status
          Nonaktif.
        </p>
        <Button type="button" onClick={() => setDeleting(false)}>
          Kembali ke profil
        </Button>
      </ActionForm>
    );
  return (
    <ActionForm
      label="Simpan montir"
      action={(f) =>
        api(
          mechanic ? `mechanics/${mechanic.id}` : "mechanics",
          mechanic ? "PATCH" : "POST",
          {
            ...values(f),
            ...(mechanic ? { active: f.get("active") === "true" } : {}),
          },
        )
      }
    >
      <div className="form-grid">
        <Field label="Nama montir">
          <input
            name="name"
            required
            maxLength={80}
            defaultValue={mechanic?.name}
          />
        </Field>
        <Field label="Keahlian utama">
          <input
            name="specialty"
            required
            maxLength={80}
            defaultValue={mechanic?.specialty}
          />
        </Field>
        <Field label="Nomor telepon (opsional)">
          <input
            name="phone"
            type="tel"
            maxLength={20}
            defaultValue={mechanic?.phone ?? ""}
          />
        </Field>
        <Field label="Siklus pembayaran">
          <select
            name="payCycle"
            value={cycle}
            onChange={(e) => setCycle(e.target.value as PayCycle)}
          >
            {Object.entries(cycleLabels).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {[
          ["dailyMinimum", "Minimum harian", mechanic?.dailyMinimum ?? 35000],
          ["weeklyMinimum", "Minimum mingguan", mechanic?.weeklyMinimum ?? 0],
          ["monthlyMinimum", "Minimum bulanan", mechanic?.monthlyMinimum ?? 0],
        ].map(([name, label, value]) => (
          <Field key={String(name)} label={`${label} (Rp)`}>
            <input
              name={String(name)}
              type="number"
              min={0}
              max={1000000000}
              required
              defaultValue={value}
            />
          </Field>
        ))}
        {mechanic && (
          <>
            <Field label="Status profil">
              <select name="active" defaultValue={String(mechanic.active)}>
                <option value="true">Aktif</option>
                <option value="false">Nonaktif</option>
              </select>
            </Field>
            <Button type="button" onClick={() => setDeleting(true)}>
              Hapus profil montir
            </Button>
          </>
        )}
      </div>
      <div className="info-box mt-5">
        <Info size={18} />
        <p>
          Ongkos periode = nilai terbesar antara total ongkos nota lunas dan
          minimum {cycleLabels[cycle].toLowerCase()}, ditambah bonus. Mingguan
          mengikuti Senin-Minggu, bulanan mengikuti bulan kalender. Periode yang
          telah dibayar tidak dapat dibayar ulang.
        </p>
      </div>
    </ActionForm>
  );
}
function WageForm({
  mechanic,
  initialDate,
}: {
  mechanic: Mechanic;
  initialDate?: string;
}) {
  const { data, revision } = useWorkshop();
  const [date, setDate] = useState(initialDate ?? data.today);
  const [bonus, setBonus] = useState(0);
  const result = useQuery<Serialized<Awaited<ReturnType<typeof payrollQuote>>>>(
    `mechanics/${mechanic.id}/quote?${new URLSearchParams({ date, bonus: String(bonus) })}`,
    revision,
    bonus,
  );
  const quote = result.data;
  return (
    <ActionForm
      label="Konfirmasi bayar ongkos"
      disabled={!quote?.payable || result.loading}
      action={() =>
        api(`mechanics/${mechanic.id}/pay`, "POST", {
          date,
          bonus,
          cycle: mechanic.payCycle,
        })
      }
    >
      <div className="stack">
        <Badge tone="info">
          Pembayaran {cycleLabels[mechanic.payCycle].toLowerCase()}
        </Badge>
        <Field
          label="Tanggal dalam periode"
          hint="Pilih tanggal yang termasuk dalam periode kerja yang ingin dibayar."
        >
          <DateInput
            required
            value={date}
            max={data.today}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Tambahan / bonus (Rp)">
          <input
            type="number"
            required
            min={0}
            max={10000000}
            value={bonus}
            onChange={(e) => setBonus(Number(e.target.value))}
          />
        </Field>
        <FormError error={result.error ?? ""} />
        {result.loading && (
          <p role="status" className="small muted">
            Menghitung ongkos periode...
          </p>
        )}
        {quote && (
          <>
            <div className="row space-between small">
              <span>Periode kerja</span>
              <strong>
                {dateLabel(quote.period.from)} - {dateLabel(quote.period.to)}
              </strong>
            </div>
            <div className="row space-between small">
              <span>Ongkos {quote.workCount} pekerjaan pada nota lunas</span>
              <strong>{money(quote.earned)}</strong>
            </div>
            <div className="row space-between small">
              <span>Penyesuaian minimum</span>
              <strong>{money(quote.adjustment)}</strong>
            </div>
            {quote.reason && (
              <div role="status" className="info-box warning">
                <Info size={18} />
                <p>{quote.reason}</p>
              </div>
            )}
            {quote.pending > 0 && (
              <div className="info-box warning">
                <Info size={18} />
                <p>
                  Masih ada {quote.pending} baris pekerjaan pada nota belum
                  lunas. Periksa pekerjaannya sebelum melanjutkan pembayaran.
                </p>
              </div>
            )}
            <div className="form-summary">
              <span>Total pembayaran</span>
              <strong>{money(quote.total)}</strong>
            </div>
          </>
        )}
        <p className="small muted">
          Nilai akhir dihitung kembali di server saat konfirmasi. Pembayaran
          otomatis dicatat sebagai pengeluaran kas hari ini.
        </p>
      </div>
    </ActionForm>
  );
}
function ExportForm({ filters }: { filters?: Record<string, string> }) {
  const { data } = useWorkshop();
  const [from, setFrom] = useState(
    filters?.from ?? data.today.slice(0, 7) + "-01",
  );
  const [to, setTo] = useState(filters?.to ?? data.today);
  // Installed Desktop 1.0.0 only allows file downloads from this exact path.
  return (
    <form action="/api/export" method="get" target="_blank" rel="noopener">
      <div className="form-grid">
        <Field label="Tanggal mulai">
          <DateInput
            name="from"
            required
            max={to}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="Tanggal akhir">
          <DateInput
            name="to"
            required
            min={from}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Field label="Isi laporan">
          <select name="kind" defaultValue={filters?.kind ?? "all"}>
            <option value="all">Semua arus kas</option>
            <option value="INCOME">Pemasukan</option>
            <option value="EXPENSE">Pengeluaran</option>
          </select>
        </Field>
        <Field label="Metode pembayaran">
          <select name="method" defaultValue={filters?.method ?? "all"}>
            <option value="all">Semua metode</option>
            <option value="CASH">Tunai</option>
            <option value="TRANSFER">Transfer</option>
            <option value="QRIS">QRIS</option>
          </select>
        </Field>
        <Field label="Keterangan atau kategori">
          <input
            name="query"
            maxLength={120}
            defaultValue={filters?.query ?? ""}
            placeholder="Opsional"
          />
        </Field>
        <Field label="Format file">
          <select name="format" defaultValue="pdf">
            <option value="pdf">PDF - siap cetak</option>
            <option value="xlsx">Excel (.xlsx) - olah data</option>
            <option value="csv">CSV - pertukaran data</option>
          </select>
        </Field>
      </div>
      <p className="small muted mt-5">
        Maksimal 10.000 transaksi per unduhan. Nilai laporan mengikuti filter di
        atas. Arus kas bukan laba bersih.
      </p>
      <div className="modal-footer">
        <Button
          type="submit"
          variant="primary"
          disabled={!from || !to || from > to}
        >
          <Download size={16} />
          Unduh laporan
        </Button>
      </div>
    </form>
  );
}
export function PaymentFields({
  total,
  method,
  setMethod,
  tendered,
  setTendered,
}: {
  total: number;
  method: string;
  setMethod: (v: string) => void;
  tendered: number;
  setTendered: (v: number) => void;
}) {
  return (
    <div className="stack">
      <div className="payment-options">
        {[
          { id: "CASH", label: "Tunai", icon: Banknote },
          { id: "TRANSFER", label: "Transfer", icon: CreditCard },
          { id: "QRIS", label: "QRIS", icon: QrCode },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            className={`payment-option ${method === m.id ? "active" : ""}`}
            aria-pressed={method === m.id}
            onClick={() => setMethod(m.id)}
          >
            <m.icon size={21} />
            {m.label}
          </button>
        ))}
      </div>
      {method === "CASH" ? (
        <>
          <Field label="Uang diterima (Rp)">
            <input
              autoFocus
              type="number"
              min="0"
              max={cashLimit}
              aria-invalid={!validCash(tendered)}
              value={Number.isFinite(tendered) ? tendered : ""}
              onChange={(e) => setTendered(e.currentTarget.valueAsNumber)}
            />
          </Field>
          <div className={`button-row ${paymentStyles.tenderChoices}`}>
            <Button type="button" onClick={() => setTendered(total)}>
              Uang pas
            </Button>
            {tenderChoices(total).map((n) => (
              <Button key={n} type="button" onClick={() => setTendered(n)}>
                {money(n)}
              </Button>
            ))}
          </div>
          {validCash(tendered) ? (
            <div className="row space-between" role="status">
              <span className="small">
                {tendered < total ? "Kekurangan pembayaran" : "Kembalian"}
              </span>
              <strong
                className={tendered < total ? "error-text" : "amount-positive"}
              >
                {money(Math.abs(tendered - total))}
              </strong>
            </div>
          ) : (
            <FormError error="Masukkan uang tunai dalam rupiah bulat dari nol hingga Rp1 miliar." />
          )}
        </>
      ) : (
        <div className="info-box">
          <Info size={18} />
          <p>
            Pastikan pembayaran {method === "QRIS" ? "QRIS" : "transfer"} sudah
            diterima sebelum melanjutkan. Aplikasi mencatat metode pembayaran;
            tidak memproses pembayaran digital.
          </p>
        </div>
      )}
    </div>
  );
}
function ExistingPayment({ sale }: { sale: Sale }) {
  const { user, close, refreshAfterSave, refresh, open, notify } = useWorkshop();
  const [method, setMethod] = useState("CASH");
  const [tendered, setTendered] = useState(sale.total);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(() => pendingPayment(user.id).read());
  const submitting = useRef(false);
  if (checking)
    return (
      <Modal
        title="Pembayaran nota"
        description="Periksa transaksi sebelumnya sebelum melanjutkan."
        onClose={() => {
          close();
          window.dispatchEvent(new Event("yonk-payment-pending"));
        }}
      >
        <PaymentCheck saleId={checking} onDone={close} />
      </Modal>
    );
  return (
    <Modal
      title="Pembayaran nota"
      description={`${sale.customer} · ${sale.number}`}
      onClose={() => !submitting.current && close()}
    >
      <div className="form-summary mb-6">
        <span>Total tagihan</span>
        <strong>{money(sale.total)}</strong>
      </div>
      <div inert={busy}>
        <PaymentFields
          total={sale.total}
          method={method}
          setMethod={setMethod}
          tendered={tendered}
          setTendered={setTendered}
        />
      </div>
      <FormError error={error} />
      <div className="modal-footer">
        <Button disabled={busy} onClick={close}>
          Periksa kembali
        </Button>
        <Button
          variant="primary"
          busy={busy}
          disabled={
            method === "CASH" &&
            (!validCash(tendered) || tendered < sale.total)
          }
          onClick={async () => {
            if (submitting.current) return;
            submitting.current = true;
            setBusy(true);
            setError("");
            const recovery = pendingPayment(user.id);
            recovery.write(sale.id);
            try {
              const paid = await api<Sale>(`sales/${sale.id}/pay`, "POST", {
                method,
                tendered: method === "CASH" ? tendered : sale.total,
                expectedUpdatedAt: sale.updatedAt,
              }, AbortSignal.timeout(25000));
              recovery.write(null);
              notify(
                paid.method !== method || (method === "CASH" && paid.tendered !== tendered)
                  ? "Nota sudah lunas dengan rincian berbeda. Periksa bukti pembayaran."
                  : "Pembayaran selesai. Stok dan kas diperbarui.",
              );
              open({ kind: "receipt", sale: paid });
              await refreshAfterSave();
            } catch (e) {
              if (rejectedCheckout(e)) {
                recovery.write(null);
                setError(e.message);
                if (e.status === 409)
                  void refresh().catch(() => notify("Muat ulang nota saat tersambung kembali.", true));
              } else setChecking(sale.id);
            } finally {
              submitting.current = false;
              setBusy(false);
            }
          }}
        >
          Selesaikan pembayaran
        </Button>
      </div>
    </Modal>
  );
}
function Receipt({ sale }: { sale: Sale }) {
  const { data } = useWorkshop();
  const paid = sale.status === "PAID";
  const voided = sale.status === "VOID";
  const StatusIcon = paid ? Check : voided ? Ban : Clock3;
  return (
    <div className="receipt">
      <div className="align-right">
        <span className="receipt-status">
          <StatusIcon size={15} aria-hidden="true" />
          {paid ? "LUNAS" : voided ? "DIBATALKAN" : "BELUM LUNAS"}
        </span>
      </div>
      <h2>YONK JAYA</h2>
      <p className="small">
        {data.settings.name}
        {data.settings.address && (
          <>
            <br />
            {data.settings.address}
          </>
        )}
        {data.settings.phone && (
          <>
            <br />
            {data.settings.phone}
          </>
        )}
      </p>
      <div className="divider" />
      <p>
        <strong>{sale.number}</strong>
        <br />
        {dateLabel(sale.paidAt ?? sale.createdAt)} ·{" "}
        {timeLabel(sale.paidAt ?? sale.createdAt)} WIB
        <br />
        Pelanggan: {sale.customer}
        {sale.plate ? ` · ${sale.plate}` : ""}
      </p>
      <table className="data-table mt-5">
        <thead>
          <tr>
            <th>Barang / jasa</th>
            <th className="numeric">Jumlah</th>
            <th className="numeric">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {sale.lines.map((l) => (
            <tr key={l.id}>
              <td>
                {l.name}
                <small className="block muted">{money(l.price)} / item</small>
              </td>
              <td className="numeric">{l.quantity}</td>
              <td className="numeric">{money(l.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row space-between mt-4">
        <span>Subtotal</span>
        <span>{money(sale.subtotal)}</span>
      </div>
      <div className="row space-between mt-2">
        <span>Diskon</span>
        <span>− {money(sale.discount)}</span>
      </div>
      <div className="receipt-total">
        <span>Total</span>
        <span>{money(sale.total)}</span>
      </div>
      {sale.status === "PAID" && (
        <>
          <div className="row space-between mt-4">
            <span>
              {sale.method === "CASH" ? "Tunai diterima" : sale.method}
            </span>
            <span>{money(sale.tendered)}</span>
          </div>
          {sale.method === "CASH" && (
            <div className="row space-between mt-2">
              <span>Kembalian</span>
              <span>{money(sale.tendered - sale.total)}</span>
            </div>
          )}
        </>
      )}
      <div className="divider" />
      <p className="small">{sale.notes || data.settings.invoiceFooter}</p>
      <p className="small muted mt-3">
        Simpan nota ini sebagai bukti transaksi.
      </p>
    </div>
  );
}
export function Assistant() {
  const { user, data } = useWorkshop();
  const [historyOpen, setHistoryOpen] = useState(false);
  const sourceLabels: Record<string, string> = {
    ai: "Hasil model",
    gemini: "Ringkasan Gemini",
    fallback: "Ringkasan aturan",
    guide: "Panduan aplikasi",
    catalog: "Katalog bengkel",
    gemini_rag: "AI · Panduan bengkel",
    rag_fallback: "Panduan bengkel",
  };
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => request.current?.abort();
  }, []);
  const [messages, setMessages] = useState<
    Array<{
      role: string;
      text: string;
      mode?: string;
      showStock?: boolean;
      source?: string;
      sku?: string;
      saved?: boolean;
    }>
  >([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const suggestions = productSuggestions(data.products, prompt);
  const last = messages.at(-1);
  const followUp =
    last?.mode === "catalog" && last.sku && user.role === "OWNER"
      ? data.products.find((item) => item.sku === last.sku)
      : undefined;
  useEffect(() => {
    if (!messages.length && !busy) return;
    log.current?.scrollTo({
      top: log.current.scrollHeight,
      behavior: "instant",
    });
  }, [messages, busy, historyOpen]);
  function stopWaiting() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    if (last?.role === "user") setPrompt((current) => current || last.text);
    input.current?.focus();
  }
  async function send(text: string, sku?: string) {
    if (!text.trim() || request.current) return;
    request.current = new AbortController();
    const { signal } = request.current;
    setBusy(true);
    setError("");
    setPrompt("");
    setMessages((history) => {
      const last = history.at(-1);
      if (last?.role === "user" && last.text === text.trim()) return history;
      return [...history, { role: "user", text: text.trim() }];
    });
    try {
      let result = await api<{
        answer: string;
        mode: string;
        jobId?: string;
        source?: string;
        saved?: boolean;
        showStock?: boolean;
      }>("assistant", "POST", { prompt: text }, signal);
      if (result.jobId) {
        const jobId = result.jobId;
        let finished = false;
        for (let attempt = 0; attempt < 90 && !signal.aborted; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          if (signal.aborted) return;
          const job = await api<{ status: string; output: ModelOutput | null }>(
            `assistant/${jobId}`,
            "GET",
            undefined,
            signal,
          );
          if (job.status === "FAILED")
            throw new Error(
              "Model belum berhasil memproses pesan. Coba kembali setelah pengelola memeriksa adapter.",
            );
          if (job.status === "SUCCEEDED" && job.output) {
            result = {
              ...result,
              mode: job.output.modelVersion === "katalog" ? "catalog" : "ai",
              answer: job.output.answer,
            };
            finished = true;
            break;
          }
        }
        if (signal.aborted) return;
        if (!finished)
          throw new Error(
            "Model belum merespons. Hubungi pengelola untuk memeriksa pemroses antrean model.",
          );
      }
      if (signal.aborted) return;
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text: result.answer,
          mode: result.mode,
          source: result.source,
          showStock: result.showStock,
          saved: result.saved,
          sku: sku && result.answer.startsWith(sku + " · ") ? sku : undefined,
        },
      ]);
    } catch (e) {
      if (signal.aborted) return;
      setError((e as Error).message);
      setPrompt((current) => current || text);
    } finally {
      if (request.current?.signal === signal) request.current = null;
      if (!signal.aborted) {
        setBusy(false);
        input.current?.focus();
      }
    }
  }
  if (historyOpen)
    return (
      <AssistantHistory back={() => {
        setHistoryOpen(false);
        requestAnimationFrame(() => input.current?.focus());
      }} />
    );
  return (
    <div className="assistant-panel">
      <div className="assistant-identity">
        <span className="assistant-avatar">
          <Sparkles size={22} />
        </span>
        <div>
          <strong>Teman kerja bengkel</strong>
          <small>Stok, lokasi & ringkasan operasional</small>
        </div>
      </div>
      <div
        ref={log}
        className="chat-log"
        role="region"
        aria-label="Riwayat percakapan"
        tabIndex={0}
      >
        <div
          role="log"
          aria-label="Percakapan dengan asisten bengkel"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          {!messages.length && (
            <div className="chat-welcome">
              <h3>Ada yang ingin Anda cek?</h3>
              <p>
                Ketik nama atau kode barang, lalu pilih hasil untuk mengecek
                stok dan lokasi rak. Anda juga bisa langsung menulis pertanyaan.
              </p>
              <small>
                Jawaban otomatis memakai data yang dapat diakses akun Anda.
                Sumber jawaban ditandai pada setiap pesan.
              </small>
            </div>
          )}
          {messages.map((m, i) => (
            <div
              className={`chat-bubble ${m.role === "user" ? "user" : ""}`}
              key={i}
            >
              <strong className="chat-sender">
                {m.role === "user" ? "Anda" : "Asisten bengkel"}
              </strong>
              {m.mode && (
                <Badge tone="info">
                  {sourceLabels[m.mode] ?? "Di luar konteks"}
                </Badge>
              )}
              {m.mode === "guide" || m.mode === "gemini_rag" || m.mode === "rag_fallback" ? (
                <GuideText text={m.text} />
              ) : (
                <p className={m.mode ? "mt-2 whitespace-pre-line" : ""}>
                  {m.text}
                </p>
              )}
              {m.source && (
                <small className="muted mt-2 block">
                  Rujukan · {m.source}
                </small>
              )}
              {m.showStock && <StockAttention />}
              {m.saved === false && (
                <small className="muted mt-2 block">
                  Jawaban ini belum tersimpan di riwayat.
                </small>
              )}
            </div>
          ))}
          {busy && (
            <p className="chat-pending flex-wrap" role="status">
              <span /> Menyiapkan jawaban…
              <CompactIconButton
                icon={CircleStop}
                label="Berhenti menunggu"
                onClick={stopWaiting}
              />
            </p>
          )}
        </div>
      </div>
      <div
        className="quick-prompts"
        key={suggestions.length ? "stock" : (followUp?.sku ?? "general")}
        role="group"
        aria-label={
          suggestions.length ? "Barang yang sesuai" : "Saran pertanyaan"
        }
      >
        {suggestions.length ? (
          suggestions.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={busy}
              className="max-w-full truncate"
              title={item.name}
              onClick={() => send(`Di rak mana SKU ${item.sku}?`, item.sku)}
            >
              Cek stok dan lokasi {item.sku} · {item.name}
            </button>
          ))
        ) : (
          <>
            {followUp && (
              <>
                <button
                  disabled={busy}
                  onClick={() =>
                    send(`Prediksi permintaan SKU ${followUp.sku} pekan ini`)
                  }
                >
                  Prediksi permintaan
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    send(`Rekomendasi pengadaan SKU ${followUp.sku}`)
                  }
                >
                  Saran pengadaan
                </button>
              </>
            )}
            {assistantPrompts[user.role].map((p) => (
              <button disabled={busy} key={p} onClick={() => send(p)}>
                {p}
              </button>
            ))}
          </>
        )}
      </div>
      <FormError
        error={
          error
            ? `${error} Pertanyaan tetap tersedia di kolom pesan untuk dicoba kembali.`
            : ""
        }
      />
      <form
        className="chat-composer"
        onSubmit={(e) => {
          e.preventDefault();
          const exact = suggestions.find(
            (item) => item.sku.toLowerCase() === prompt.trim().toLowerCase(),
          );
          if (exact) send(`Di rak mana SKU ${exact.sku}?`, exact.sku);
          else send(prompt);
        }}
      >
        <input
          ref={input}
          aria-label="Pertanyaan untuk asisten"
          placeholder="Tanyakan tentang bengkel…"
          maxLength={1000}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={!prompt.trim()}
          aria-busy={busy}
          aria-label="Kirim pertanyaan"
        >
          {!busy && <Send size={18} />}
        </Button>
      </form>
      <div className="flex shrink-0 items-center gap-3">
        <CompactIconButton
          icon={History}
          label="Riwayat jawaban"
          disabled={busy}
          onClick={() => setHistoryOpen(true)}
        />
        <p className="small muted text-xs!">
          Asisten tidak mengubah transaksi. Riwayat jawaban model tersedia selama 7 hari.
        </p>
      </div>
    </div>
  );
}
