"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import {
  catalogPriceReview,
  peerMedian,
  PriceReviewRequired,
  type PriceReview,
} from "@/lib/catalog-price-review";
import { CatalogPriceWarning } from "./catalog-price-warning";
import { money, number } from "@/lib/format";
import {
  editProductSchema,
  catalogTextKey,
  MAX_PRODUCT_PRICE,
  MIN_PRODUCT_PRICE,
  normalizeProductSku,
  productIdentityKey,
  productLimits,
  productSchema,
} from "@/lib/schemas";
import type { Product } from "@/lib/types";
import { priceCorrections } from "@/lib/stock-price-corrections";
import { OtherRacks } from "./stock-other-racks";
import { Button, Field, FormError, Modal } from "./ui";
import { AppError } from "@/lib/errors";
import { ProductNumberField } from "./product-number-field";
import { useQuery } from "./use-query";
import { useWorkshop } from "./workshop";

type ProductDetails = ReturnType<typeof productSchema.parse>;
const units = ["pcs", "botol", "set", "liter", "pasang"];

export function ProductModal({ product }: { product?: Product }) {
  const { data, reviewProducts, revision, open, close, notify, refresh } =
    useWorkshop();
  const [attempt, setAttempt] = useState(0);
  const [originalVersion] = useState(product?.updatedAt);
  const currentVersion = useMemo(
    () =>
      product
        ? (
            data.products.find((item) => item.id === product.id) ??
            reviewProducts.find((item) => item.id === product.id)
          )?.updatedAt
        : undefined,
    [data.products, reviewProducts, product],
  );
  const conflict =
    originalVersion && originalVersion !== currentVersion
      ? "Data barang berubah. Tutup formulir ini dan buka kembali barang untuk memeriksa data terbaru."
      : "";
  const catalog = useQuery<{ codes: string[]; suggested: string }>(
    "products/codes",
    revision + attempt,
  );
  const used = useMemo(() => {
    const counts = new Map<string, number>();
    for (const code of catalog.data?.codes ?? []) {
      const key = normalizeProductSku(code);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [catalog.data]);
  const usedCodeOptions = useMemo(
    () =>
      catalog.data?.codes
        .filter((code) => code !== product?.sku)
        .map((code) => (
          <option value={code} key={code}>
            {code}
          </option>
        )),
    [catalog.data, product?.sku],
  );
  const suggested = catalog.data?.suggested ?? "";
  const locations = useMemo(
    () =>
      [...new Set(data.products.map((item) => item.location))].sort(
        new Intl.Collator("id", { numeric: true }).compare,
      ),
    [data.products],
  );
  const [choice, setChoice] = useState(product?.sku ?? ":suggested");
  const [manual, setManual] = useState("");
  const sku = normalizeProductSku(
    choice === ":suggested"
      ? suggested
      : choice === ":custom"
        ? manual
        : choice,
  );
  const codeTaken = (code: string) =>
    (used.get(code) ?? 0) >
    (product && code === normalizeProductSku(product.sku) ? 1 : 0);
  const taken = codeTaken(sku);
  const existing = taken
    ? data.products.find((item) => normalizeProductSku(item.sku) === sku)
    : undefined;
  const categories = useMemo(
    () =>
      [
        ...new Set(
          data.products
            .map((item) => item.category)
            .concat(product?.category ?? []),
        ),
      ].sort((a, b) => a.localeCompare(b, "id")),
    [data.products, product?.category],
  );
  const [category, setCategory] = useState(
    product?.category ?? (!categories.length ? ":new" : ""),
  );
  const [buy, setBuy] = useState(product ? String(product.buyPrice) : "");
  const [sell, setSell] = useState(product ? String(product.sellPrice) : "");
  const [stock, setStock] = useState(String(product?.stock ?? 0));
  const [minimum, setMinimum] = useState(String(product?.minStock ?? 5));
  const [review, setReview] = useState<ProductDetails | null>(null);
  const [priceReview, setPriceReview] = useState<PriceReview>();
  const reviewConflict =
    conflict ||
    (review && codeTaken(review.sku)
      ? `Kode ${review.sku} baru saja dipakai. Kembali mengubah dan periksa kode barang.`
      : "");
  const corrections =
    review && priceReview
      ? priceCorrections(review, product?.needsReview ? undefined : product)
      : [];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);

  function examine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog.data || taken) return;
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const schema =
      product && form.category === product.category
        ? editProductSchema
        : product
          ? editProductSchema.extend({ category: productSchema.shape.category })
          : productSchema;
    const result = schema.safeParse({ ...form, sku });
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    const identity = productIdentityKey(result.data);
    const duplicate = data.products
      .concat(reviewProducts)
      .find(
        (item) =>
          item.id !== product?.id && productIdentityKey(item) === identity,
      );
    if (duplicate) {
      setError(
        `Nama, kategori, satuan, dan lokasi sudah terdaftar dengan kode ${duplicate.sku}. ${duplicate.needsReview ? "Periksa data barang tersebut di halaman Stok & Lokasi." : "Untuk menambah stoknya, gunakan Barang masuk."}`,
      );
      return;
    }
    setError("");
    const current = product?.needsReview ? undefined : product;
    const peers = current
      ? undefined
      : peerMedian(
          data.products.filter(
            (item) =>
              !item.needsReview &&
              item.id !== product?.id &&
              catalogTextKey(item.category) ===
                catalogTextKey(result.data.category) &&
              catalogTextKey(item.unit) === catalogTextKey(result.data.unit),
          ),
        );
    setPriceReview(catalogPriceReview(result.data, current, peers));
    setReview(result.data);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || saving.current || reviewConflict) return;
    const confirmation = new FormData(event.currentTarget).get(
      "priceConfirmation",
    );
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await api(
        product ? `products/${product.id}` : "products",
        product ? "PATCH" : "POST",
        {
          ...review,
          priceConfirmation: confirmation ?? undefined,
          expectedUpdatedAt: originalVersion,
        },
      );
    } catch (cause) {
      if (cause instanceof PriceReviewRequired) setPriceReview(cause.review);
      if (product && cause instanceof AppError && cause.status === 409)
        void refresh().catch(() =>
          notify("Muat ulang daftar barang saat tersambung kembali.", true),
        );
      setError((cause as Error).message);
      setAttempt((n) => n + 1);
      setBusy(false);
      saving.current = false;
      return;
    }
    close();
    notify("Barang berhasil disimpan.");
    try {
      await refresh();
    } catch {
      notify(
        "Barang sudah tersimpan. Muat ulang daftar untuk melihat perubahan.",
        true,
      );
    }
  }

  const margin = Number(sell) - Number(buy);
  const codeError = taken
    ? `Kode ${sku} sudah digunakan${existing ? " untuk " + existing.name : ""}. Pilih kode lain.`
    : undefined;
  return (
    <Modal
      title={
        review
          ? "Periksa data barang"
          : product
            ? "Ubah barang"
            : "Tambah barang baru"
      }
      description={
        review
          ? "Cocokkan nominal harga, jumlah stok, dan lokasi sebelum menyimpan."
          : "Lengkapi identitas, harga per satuan, dan lokasi penyimpanan barang."
      }
      onClose={() => {
        if (!saving.current) close();
      }}
    >
      <form className="product-form" hidden={!!review} onSubmit={examine}>
        <fieldset className="form-section">
          <legend>01 · Informasi barang</legend>
          <div className="form-grid">
            <Field
              label="Kode barang"
              error={choice !== ":custom" ? codeError : undefined}
            >
              <select
                value={choice}
                disabled={!catalog.data}
                onChange={(e) => {
                  setChoice(e.target.value);
                  setError("");
                }}
              >
                {product && (
                  <option value={product.sku}>
                    {product.sku} · Kode saat ini
                  </option>
                )}
                <option value=":suggested">
                  {catalog.data
                    ? `${suggested} · Kode tersedia`
                    : "Memuat kode barang…"}
                </option>
                <option value=":custom">Masukkan kode sendiri</option>
                <optgroup label="Kode yang telah digunakan">
                  {usedCodeOptions}
                </optgroup>
              </select>
            </Field>
            <Field label="Nama barang">
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={product?.name}
                placeholder="Nama sparepart"
              />
            </Field>
            {choice === ":custom" && (
              <Field label="Kode barang baru" error={codeError}>
                <input
                  name="sku"
                  required
                  value={manual}
                  maxLength={40}
                  pattern={"[a-zA-Z0-9_\\-]+"}
                  title="Gunakan huruf, angka, tanda hubung, atau garis bawah."
                  onChange={(e) =>
                    setManual(normalizeProductSku(e.target.value))
                  }
                />
              </Field>
            )}
            {catalog.error && (
              <div className="field-full">
                <FormError error={catalog.error} />
                <Button type="button" onClick={() => setAttempt((n) => n + 1)}>
                  Muat ulang kode
                </Button>
              </div>
            )}
            {existing && !product && (
              <div className="field-full">
                <Button
                  type="button"
                  onClick={() => open({ kind: "receive", product: existing })}
                >
                  Catat barang masuk
                </Button>
              </div>
            )}
            {taken &&
              !existing &&
              !product &&
              reviewProducts.some(
                (item) => normalizeProductSku(item.sku) === sku,
              ) && (
                <p className="small muted field-full">
                  Periksa kode ini pada daftar barang yang perlu dikoreksi di
                  halaman Stok &amp; Lokasi.
                </p>
              )}
            <Field label="Kategori">
              <select
                required
                name={category === ":new" ? undefined : "category"}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="" disabled>
                  Pilih kategori
                </option>
                {categories.map((c) => (
                  <option value={c} key={c}>
                    {c}
                  </option>
                ))}
                <option value=":new">Tambah kategori baru...</option>
              </select>
            </Field>
            {category === ":new" && (
              <Field label="Nama kategori baru">
                <input
                  required
                  name="category"
                  maxLength={productLimits.category}
                  placeholder="Maksimal 50 karakter"
                />
              </Field>
            )}
            <Field label="Satuan">
              <select name="unit" defaultValue={product?.unit ?? "pcs"}>
                {[...new Set(units.concat(product?.unit ?? []))].map((unit) => (
                  <option key={unit}>{unit}</option>
                ))}
              </select>
            </Field>
          </div>
        </fieldset>
        <fieldset className="form-section">
          <legend>02 · Harga</legend>
          <p className="small muted mb-3">
            Harga per satuan dapat diisi mulai {money(MIN_PRODUCT_PRICE)} hingga{" "}
            {money(MAX_PRODUCT_PRICE)}.
          </p>
          <div className="form-grid">
            <ProductNumberField
              name="buyPrice"
              label="Harga beli / modal (Rp)"
              value={buy}
              onChange={setBuy}
              currency
              min={MIN_PRODUCT_PRICE}
              max={MAX_PRODUCT_PRICE}
            />
            <ProductNumberField
              name="sellPrice"
              label="Harga jual (Rp)"
              value={sell}
              onChange={setSell}
              currency
              min={MIN_PRODUCT_PRICE}
              max={MAX_PRODUCT_PRICE}
            />
          </div>
          {buy !== "" &&
            sell !== "" &&
            Number.isInteger(Number(buy)) &&
            Number(buy) >= MIN_PRODUCT_PRICE &&
            Number(buy) <= MAX_PRODUCT_PRICE &&
            Number.isInteger(Number(sell)) &&
            Number(sell) >= MIN_PRODUCT_PRICE &&
            Number(sell) <= MAX_PRODUCT_PRICE && (
              <p className="small muted mt-3">
                Margin kotor per unit: {money(margin)}
                {Number(sell) > 0 &&
                  ` (${number(Number(((100 * margin) / Number(sell)).toFixed(1)))}%)`}
                .
              </p>
            )}
        </fieldset>
        <fieldset className="form-section">
          <legend>03 · Stok dan lokasi</legend>
          <div className="form-grid">
            <ProductNumberField
              name="stock"
              label={product ? "Stok saat ini" : "Stok awal"}
              value={stock}
              onChange={setStock}
              max={productLimits.initialStock}
              readOnly={!!product}
              hint={
                product
                  ? "Gunakan Barang masuk untuk menambah stok."
                  : undefined
              }
            />
            <ProductNumberField
              name="minStock"
              label="Batas minimum"
              value={minimum}
              onChange={setMinimum}
              max={productLimits.minimum}
            />
            <div className="field-full">
              <Field label="Lokasi penyimpanan">
                <input
                  name="location"
                  list="product-locations"
                  required
                  maxLength={60}
                  defaultValue={product?.location}
                  placeholder="Contoh: Rak A-2"
                />
              </Field>
              <datalist id="product-locations">
                {locations.map((location) => (
                  <option key={location} value={location} />
                ))}
              </datalist>
            </div>
          </div>
        </fieldset>
        <FormError error={conflict || error} />
        <div className="modal-footer">
          <Button type="button" onClick={close}>
            Batal
          </Button>
          <button
            ref={reviewButton}
            className="button primary"
            type="submit"
            disabled={!catalog.data || taken || !!conflict}
          >
            Periksa barang
          </button>
        </div>
      </form>
      {review && (
        <form onSubmit={save}>
          <h3
            ref={reviewHeading}
            className="product-review-heading"
            tabIndex={-1}
          >
            {review.name}
          </h3>
          <p className="small muted">
            {review.sku} · {review.category}
          </p>
          <dl className="product-review">
            {[
              ["Harga beli per satuan", money(review.buyPrice)],
              ["Harga jual per satuan", money(review.sellPrice)],
              [
                product ? "Stok saat ini" : "Stok awal",
                `${number(review.stock)} ${review.unit}`,
              ],
              ["Batas minimum", `${number(review.minStock)} ${review.unit}`],
              ["Lokasi penyimpanan", review.location],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <OtherRacks
            products={data.products}
            selection={review}
            currentId={product?.id}
            reviewing
          />
          {review.stock <= review.minStock && (
            <p className="data-note wrap-anywhere">
              {review.stock === 0
                ? "Stok habis."
                : "Stok di batas minimum atau lebih rendah."}{" "}
              Barang akan masuk daftar belanja di {review.location}. Untuk
              melewati batas minimum, tambahkan{" "}
              <strong>
                {number(review.minStock + 1 - review.stock)} {review.unit}
              </strong>{" "}
              saat barang diterima.
            </p>
          )}
          <CatalogPriceWarning review={priceReview} />
          {corrections.length > 0 && !reviewConflict && (
            <div className="mt-3 grid justify-items-start gap-2">
              <p className="small muted">
                Salah jumlah nol? Pilih nominal jika sesuai dengan nota. Periksa
                ulang formulir sebelum menyimpan.
              </p>
              {corrections.map(({ field, amount }) => (
                <Button
                  key={field}
                  type="button"
                  className="max-w-full whitespace-normal!"
                  disabled={busy}
                  onClick={() => {
                    if (field === "buyPrice") setBuy(String(amount));
                    else setSell(String(amount));
                    setReview(null);
                    setPriceReview(undefined);
                    setError("");
                    requestAnimationFrame(() => {
                      const control =
                        reviewButton.current?.form?.elements.namedItem(field);
                      if (control instanceof HTMLInputElement) control.focus();
                    });
                  }}
                >
                  Ubah harga {field === "buyPrice" ? "beli" : "jual"} ke{" "}
                  {money(amount)}
                </Button>
              ))}
            </div>
          )}
          <FormError error={reviewConflict || error} />
          <div className="modal-footer">
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                setReview(null);
                setError("");
                requestAnimationFrame(() => reviewButton.current?.focus());
              }}
            >
              Kembali mengubah
            </Button>
            <Button
              type="submit"
              busy={busy}
              disabled={!!reviewConflict}
              variant="primary"
            >
              {product ? "Simpan perubahan" : "Simpan barang"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
