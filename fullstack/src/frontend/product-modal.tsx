"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { money, number } from "@/lib/format";
import { editProductSchema, productLimits, productSchema } from "@/lib/schemas";
import type { Product } from "@/lib/types";
import { Button, Field, FormError, Modal } from "./ui";
import { useQuery } from "./use-query";
import { useWorkshop } from "./workshop";

type ProductDetails = ReturnType<typeof productSchema.parse>;
const units = ["pcs", "botol", "set", "liter", "pasang"];

function QuantityField({
  name,
  label,
  value,
  onChange,
  max,
  readOnly = false,
  hint,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  max: number;
  readOnly?: boolean;
  hint?: string;
}) {
  const invalid =
    !readOnly && value !== "" && (!/^\d+$/.test(value) || Number(value) > max);
  return (
    <Field
      label={label}
      hint={hint}
      error={
        invalid
          ? `Masukkan bilangan bulat dari 0 sampai ${number(max)}.`
          : undefined
      }
    >
      <input
        name={name}
        type="number"
        inputMode="numeric"
        required
        min={0}
        max={max}
        step={1}
        value={value}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export function ProductModal({ product }: { product?: Product }) {
  const { data, revision, open, close, notify, refresh } = useWorkshop();
  const [attempt, setAttempt] = useState(0);
  const catalog = useQuery<{ codes: string[] }>(
    "products/codes",
    revision + attempt,
  );
  const used = useMemo(
    () => new Set(catalog.data?.codes.map((c) => c.toUpperCase())),
    [catalog.data],
  );
  const suggested = useMemo(() => {
    let serial = 1;
    while (used.has(`BRG-${String(serial).padStart(3, "0")}`)) serial++;
    return `BRG-${String(serial).padStart(3, "0")}`;
  }, [used]);
  const [choice, setChoice] = useState(product?.sku ?? ":suggested");
  const [manual, setManual] = useState("");
  const sku = (
    choice === ":suggested" ? suggested : choice === ":custom" ? manual : choice
  ).trim();
  const taken =
    used.has(sku.toUpperCase()) &&
    sku.toUpperCase() !== product?.sku.toUpperCase();
  const existing = taken
    ? data.products.find((item) => item.sku.toUpperCase() === sku.toUpperCase())
    : undefined;
  const categories = [
    ...new Set(
      data.products
        .map((item) => item.category)
        .concat(product?.category ?? []),
    ),
  ].sort((a, b) => a.localeCompare(b, "id"));
  const [category, setCategory] = useState(
    product?.category ?? (!categories.length ? ":new" : ""),
  );
  const [buy, setBuy] = useState(product ? String(product.buyPrice) : "");
  const [sell, setSell] = useState(product ? String(product.sellPrice) : "");
  const [stock, setStock] = useState(String(product?.stock ?? 0));
  const [minimum, setMinimum] = useState(String(product?.minStock ?? 5));
  const [review, setReview] = useState<ProductDetails | null>(null);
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
    const schema = product ? editProductSchema : productSchema;
    const result = schema.safeParse({ ...form, sku });
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    setError("");
    setReview(result.data);
  }

  async function save() {
    if (!review || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await api(
        product ? `products/${product.id}` : "products",
        product ? "PATCH" : "POST",
        review,
      );
    } catch (cause) {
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
                  {catalog.data?.codes
                    .filter((code) => code !== product?.sku)
                    .map((code) => (
                      <option value={code} key={code}>
                        {code}
                      </option>
                    ))}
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
                  onChange={(e) => setManual(e.target.value)}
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
                  maxLength={60}
                  placeholder="Nama kategori"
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
          <div className="form-grid">
            <QuantityField
              name="buyPrice"
              label="Harga beli / modal (Rp)"
              value={buy}
              onChange={setBuy}
              max={productLimits.price}
            />
            <QuantityField
              name="sellPrice"
              label="Harga jual (Rp)"
              value={sell}
              onChange={setSell}
              max={productLimits.price}
            />
          </div>
          {buy !== "" &&
            sell !== "" &&
            Number(buy) >= 0 &&
            Number(sell) >= 0 && (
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
            <QuantityField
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
            <QuantityField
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
                  required
                  maxLength={60}
                  defaultValue={product?.location}
                  placeholder="Contoh: Rak A-2"
                />
              </Field>
            </div>
          </div>
        </fieldset>
        <FormError error={error} />
        <div className="modal-footer">
          <Button type="button" onClick={close}>
            Batal
          </Button>
          <button
            ref={reviewButton}
            className="button primary"
            type="submit"
            disabled={!catalog.data || taken}
          >
            Periksa barang
          </button>
        </div>
      </form>
      {review && (
        <>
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
          <FormError error={error} />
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
            <Button type="button" busy={busy} variant="primary" onClick={save}>
              {product ? "Simpan perubahan" : "Simpan barang"}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
