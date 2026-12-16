import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { AppError } from "../lib/errors";
import { dayBounds, localDate } from "../lib/format";
import { dailyWage, totals } from "../lib/business";
import {
  availableProductCode,
  catalogTextKey,
  saleSchema,
  productSchema,
  editProductSchema,
  movementSchema,
  cashSchema,
  mechanicSchema,
  dateSchema,
} from "../lib/schemas";
import { z } from "zod";
import { payrollPeriod } from "../lib/payroll";
import { publishOperationalEvent } from "./notifications";
import { settingsDefaults } from "../lib/settings-contract";
import {
  catalogPriceReview,
  MIN_PRICE_PEERS,
  receiptPriceReview,
  requirePriceConfirmation,
} from "../lib/catalog-price-review";
import type { User } from "../lib/types";
type Tx = Prisma.TransactionClient;

export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(work, {
        isolationLevel: "Serializable",
        timeout: 15000,
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2034" &&
        attempt < 2
      )
        continue;
      throw e;
    }
  }
  throw new AppError("Data berubah bersamaan. Silakan coba lagi.", 409);
}
async function openCashDay(tx: Tx, date: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"cash:" + date}))`;
  if (await tx.cashClose.findFirst({ where: { date: { gte: date } } }))
    throw new AppError(
      "Periode kas ini sudah ditutup. Pilih tanggal setelah penutupan terakhir.",
      409,
    );
}
async function audit(
  tx: Tx,
  userId: string,
  action: string,
  entity: string,
  detail: string,
) {
  const event = await tx.auditLog.create({
    data: { userId, action, entity, detail },
  });
  await publishOperationalEvent(tx, event);
}
export async function productCodes(includeReview = false) {
  const products = await db.product.findMany({
    select: { sku: true, needsReview: true },
    orderBy: { sku: "asc" },
  });
  // Reserved codes remain unavailable even when the cashier cannot see them.
  return {
    codes: products
      .filter((product) => includeReview || !product.needsReview)
      .map((product) => product.sku),
    suggested: availableProductCode(products.map((product) => product.sku)),
  };
}
async function checkCatalogEntry(
  tx: Tx,
  entry: z.infer<typeof productSchema>,
  currentId?: string,
) {
  const matches = await tx.$queryRaw<{ sameCode: boolean }[]>`
    SELECT catalog_sku_key(sku) = catalog_sku_key(${entry.sku}) AS "sameCode"
    FROM "Product" WHERE (
      catalog_sku_key(sku) = catalog_sku_key(${entry.sku}) OR
      (active AND catalog_text_key(name) = catalog_text_key(${entry.name})
              AND catalog_text_key(category) = catalog_text_key(${entry.category})
              AND catalog_text_key(unit) = catalog_text_key(${entry.unit})
              AND catalog_text_key(location) = catalog_text_key(${entry.location})))
    ${currentId ? Prisma.sql`AND id <> ${currentId}` : Prisma.empty}
    ORDER BY "sameCode" DESC
    LIMIT 1
  `;
  if (matches.length)
    throw new AppError(
      matches[0].sameCode
        ? "Kode barang sudah digunakan. Pilih kode lain."
        : "Barang dengan nama, kategori, satuan, dan lokasi ini sudah ada. Gunakan penerimaan stok untuk menambah jumlahnya.",
      409,
    );
}
export async function createProduct(input: unknown, userId: string) {
  const { priceConfirmation, ...data } = productSchema.parse(input);
  return transaction(async (tx) => {
    await checkCatalogEntry(tx, data);
    const peers = await comparableCatalogPrices(tx, data);
    requirePriceConfirmation(
      catalogPriceReview(data, undefined, peers),
      priceConfirmation,
    );
    const product = await tx.product.create({ data });
    await tx.stockMovement.create({
      data: {
        productId: product.id,
        kind: "INITIAL",
        quantity: data.stock,
        stockAfter: data.stock,
        note: "Stok awal saat barang dibuat",
      },
    });
    await audit(tx, userId, "CREATE_PRODUCT", product.id, data.sku);
    return product;
  });
}
async function comparableCatalogPrices(
  tx: Tx,
  item: { category: string; unit: string },
) {
  const [median] = await tx.$queryRaw<
    { buyPrice: number; sellPrice: number }[]
  >`
    SELECT floor(percentile_cont(0.5) WITHIN GROUP (ORDER BY "buyPrice") + 0.5)::int AS "buyPrice",
           floor(percentile_cont(0.5) WITHIN GROUP (ORDER BY "sellPrice") + 0.5)::int AS "sellPrice"
    FROM "Product"
    WHERE active AND NOT "needsReview"
      AND catalog_text_key(category) = catalog_text_key(${item.category})
      AND catalog_text_key(unit) = catalog_text_key(${item.unit})
    HAVING count(*) >= ${MIN_PRICE_PEERS}
  `;
  return median;
}
export async function updateProduct(
  id: string,
  input: unknown,
  userId: string,
) {
  const entry = editProductSchema
    .extend({
      expectedUpdatedAt: z.string().datetime().optional(),
    })
    .parse(input);
  const {
    stock: _stock,
    priceConfirmation,
    expectedUpdatedAt,
    ...data
  } = entry;
  void _stock;
  return transaction(async (tx) => {
    const old = await tx.product.findUnique({ where: { id } });
    if (!old || !old.active) throw new AppError("Barang tidak ditemukan.", 404);
    if (data.category !== old.category)
      productSchema.shape.category.parse(data.category);
    if (
      old.needsReview &&
      !(await tx.user.findFirst({
        where: { id: userId, role: "OWNER", status: "ACTIVE" },
        select: { id: true },
      }))
    )
      throw new AppError(
        "Hanya pemilik aktif yang dapat mengoreksi barang ini.",
        403,
      );
    if (expectedUpdatedAt && old.updatedAt.toISOString() !== expectedUpdatedAt)
      throw new AppError(
        "Data barang berubah. Buka kembali formulir untuk melihat data terbaru.",
        409,
      );
    await checkCatalogEntry(tx, entry, id);
    const peers = old.needsReview
      ? await comparableCatalogPrices(tx, data)
      : undefined;
    requirePriceConfirmation(
      catalogPriceReview(data, old.needsReview ? undefined : old, peers),
      priceConfirmation,
    );
    const product = await tx.product.update({
      where: { id },
      data: { ...data, needsReview: false },
    });
    if (catalogTextKey(old.location) !== catalogTextKey(data.location))
      await tx.stockMovement.create({
        data: {
          productId: id,
          kind: "MOVE",
          quantity: 0,
          stockAfter: old.stock,
          note: `${old.location} → ${data.location}`,
        },
      });
    await audit(tx, userId, "UPDATE_PRODUCT", id, data.sku);
    return product;
  });
}
export async function archiveProduct(id: string, userId: string) {
  return transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id } });
    if (!product || !product.active)
      throw new AppError("Barang tidak ditemukan.", 404);
    if (product.stock !== 0)
      throw new AppError("Barang dengan stok tersisa tidak dapat diarsipkan.");
    await tx.product.update({ where: { id }, data: { active: false } });
    await audit(tx, userId, "ARCHIVE_PRODUCT", id, product.sku);
  });
}
export async function receiveStock(id: string, input: unknown, userId: string) {
  const data = movementSchema.parse(input);
  const amount = data.quantity * data.cost;
  if (amount > 1_000_000_000)
    throw new AppError("Nilai pembelian terlalu besar.");
  return transaction(async (tx) => {
    const date = data.date ?? localDate();
    if (date > localDate())
      throw new AppError("Tanggal pembelian tidak boleh di masa mendatang.");
    const reference = data.requestKey
      ? `receipt:${data.requestKey}`
      : undefined;
    if (reference) {
      const prior = await tx.stockMovement.findFirst({
        where: { productId: id, recordedById: userId, kind: "IN", reference },
      });
      if (prior) {
        if (
          prior.quantity !== data.quantity ||
          prior.unitCost !== data.cost ||
          (data.date !== undefined && prior.purchaseDate !== date) ||
          prior.note !== `${data.supplier}. ${data.note}` ||
          prior.supplier !== data.supplier
        ) {
          throw new AppError(
            "Penerimaan ini sudah dicatat dengan rincian berbeda. Periksa riwayat barang.",
            409,
          );
        }
        return tx.product.findUniqueOrThrow({ where: { id } });
      }
    }
    await openCashDay(tx, date);
    const existing = await tx.product.findUnique({ where: { id } });
    if (!existing?.active) throw new AppError("Barang tidak ditemukan.", 404);
    if (existing.needsReview)
      throw new AppError(
        "Pemilik perlu memperbaiki data katalog barang ini sebelum menerima stok.",
        409,
      );
    if (existing.stock + data.quantity > 1_000_000)
      throw new AppError("Jumlah stok melewati batas.");
    requirePriceConfirmation(
      receiptPriceReview(existing, data.cost),
      data.priceConfirmation,
    );
    // Weighted average cost; sale lines retain immutable cost snapshots.
    const cost = Math.round(
      (existing.stock * existing.buyPrice + amount) /
        (existing.stock + data.quantity),
    );
    const product = await tx.product.update({
      where: { id },
      data: { stock: { increment: data.quantity }, buyPrice: cost },
    });
    const receipt = await tx.stockMovement.create({
      data: {
        productId: id,
        kind: "IN",
        reference,
        supplier: data.supplier,
        purchaseDate: date,
        recordedById: userId,
        unitCost: data.cost,
        quantity: data.quantity,
        stockAfter: product.stock,
        note: `${data.supplier}. ${data.note}`,
      },
    });
    if (amount > 0)
      await tx.cashEntry.create({
        data: {
          kind: "EXPENSE",
          category: "Pembelian stok",
          description: `${data.quantity} ${product.unit} ${product.name} - ${data.supplier}`,
          amount,
          recordedById: userId,
          purchaseMovementId: receipt.id,
          date,
        },
      });
    await audit(tx, userId, "RECEIVE_STOCK", id, `${data.quantity} unit`);
    return product;
  });
}
export async function moveProduct(
  id: string,
  location: string,
  userId: string,
  expectedUpdatedAt?: string,
) {
  const destination = productSchema.shape.location.parse(location);
  return transaction(async (tx) => {
    const old = await tx.product.findUnique({ where: { id } });
    if (!old?.active) throw new AppError("Barang tidak ditemukan.", 404);
    if (old.needsReview)
      throw new AppError(
        "Periksa data barang melalui Ubah barang sebelum memindahkan lokasinya.",
        409,
      );
    if (expectedUpdatedAt && old.updatedAt.toISOString() !== expectedUpdatedAt)
      throw new AppError(
        "Data barang berubah. Periksa lokasi terbaru sebelum memindahkannya.",
        409,
      );
    if (catalogTextKey(old.location) === catalogTextKey(destination))
      throw new AppError("Pilih lokasi yang berbeda.");
    await checkCatalogEntry(tx, { ...old, location: destination }, id);
    const product = await tx.product.update({
      where: { id },
      data: { location: destination },
    });
    await tx.stockMovement.create({
      data: {
        productId: id,
        kind: "MOVE",
        quantity: 0,
        stockAfter: product.stock,
        note: `${old.location} → ${destination}`,
      },
    });
    await audit(
      tx,
      userId,
      "MOVE_PRODUCT",
      id,
      `${old.location} → ${destination}`,
    );
    return product;
  });
}
async function deductStock(
  tx: Tx,
  lines: Array<{ productId: string | null; quantity: number; name: string }>,
  reference: string,
) {
  const quantities = new Map<string, { quantity: number; name: string }>();
  for (const line of lines)
    if (line.productId) {
      const current = quantities.get(line.productId);
      quantities.set(line.productId, {
        name: line.name,
        quantity: (current?.quantity ?? 0) + line.quantity,
      });
    }
  for (const [id, line] of [...quantities.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const changed = await tx.product.updateMany({
      where: {
        id,
        active: true,
        needsReview: false,
        stock: { gte: line.quantity },
      },
      data: { stock: { decrement: line.quantity } },
    });
    if (changed.count !== 1)
      throw new AppError(
        `Stok ${line.name} tidak cukup. Perbarui jumlah barang di nota.`,
        409,
      );
    const product = await tx.product.findUniqueOrThrow({ where: { id } });
    await tx.stockMovement.create({
      data: {
        productId: id,
        kind: "OUT",
        quantity: -line.quantity,
        stockAfter: product.stock,
        note: `Penjualan ${reference}`,
        reference,
      },
    });
  }
}
// Only the issuing user can recover an unsent receipt by its private key.
// Assigned cashiers may also finish a shared draft (the same scope as paySale).
export async function confirmSale(userId: string, input: unknown) {
  const lookup = z
    .union([
      z.object({ requestKey: z.string().uuid() }).strict(),
      z.object({ saleId: z.string().min(1).max(100) }).strict(),
    ])
    .parse(input);
  const sale = await db.sale.findFirst({
    where:
      "requestKey" in lookup
        ? { requestKey: lookup.requestKey, userId }
        : { id: lookup.saleId },
    include: { lines: true },
  });
  return { sale };
}

export async function createSale(
  input: unknown,
  userId: string,
  dispatchService = false,
) {
  const data = saleSchema.parse(input);
  return transaction(async (tx) => {
    const duplicate = await tx.sale.findUnique({
      where: { requestKey: data.requestKey },
      include: { lines: true },
    });
    if (duplicate) {
      if (duplicate.userId !== userId)
        throw new AppError("Kunci transaksi sudah digunakan.", 409);
      return duplicate;
    }
    const date = localDate();
    if (
      dispatchService &&
      data.status === "PAID" &&
      data.lines.some((l) => l.kind === "service")
    )
      throw new AppError(
        "Kirim jasa ke antrean montir terlebih dahulu. Pembayaran tersedia setelah servis selesai.",
        409,
      );
    if (data.status === "PAID") await openCashDay(tx, date);
    const quantities = new Map<string, number>();
    for (const { kind, productId, quantity } of data.lines) {
      if (kind === "product" && productId)
        quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
    }
    const products = quantities.size
      ? await tx.product.findMany({
          where: { id: { in: [...quantities.keys()] } },
        })
      : [];
    const catalog = new Map(products.map((product) => [product.id, product]));
    const lines = [];
    for (const line of data.lines) {
      if (line.kind === "product") {
        if (!line.productId) throw new AppError("Pilih barang dari katalog.");
        const product = catalog.get(line.productId);
        if (!product?.active) throw new AppError("Barang tidak tersedia.", 409);
        if (product.needsReview)
          throw new AppError(
            "Barang perlu diperiksa oleh pemilik sebelum ditambahkan ke nota.",
            409,
          );
        if (dispatchService && line.price !== product.sellPrice)
          throw new AppError(
            `Harga ${product.name} berubah. Periksa harga terbaru sebelum melanjutkan.`,
            409,
          );
        if ((quantities.get(product.id) ?? 0) > product.stock)
          throw new AppError(
            `Stok ${product.name} tidak cukup. Perbarui jumlah barang di nota.`,
            409,
          );
        lines.push({
          productId: product.id,
          name: product.name,
          category: product.category,
          kind: "product" as const,
          quantity: line.quantity,
          price: product.sellPrice,
          cost: product.buyPrice,
          subtotal: product.sellPrice * line.quantity,
          wage: 0,
        });
      } else {
        if (
          !line.mechanicId ||
          !(await tx.mechanic.findFirst({
            where: { id: line.mechanicId, active: true },
          }))
        )
          throw new AppError("Pilih montir aktif untuk jasa servis.", 409);
        if (line.wage > line.price * line.quantity)
          throw new AppError(
            "Ongkos montir tidak boleh melebihi subtotal jasa.",
          );
        lines.push({
          productId: null,
          name: line.name,
          category: "Jasa Servis",
          kind: "service" as const,
          progress:
            data.status === "PAID" ? ("DONE" as const) : ("PENDING" as const),
          quantity: line.quantity,
          price: line.price,
          cost: 0,
          subtotal: line.price * line.quantity,
          mechanicId: line.mechanicId,
          difficulty: line.difficulty ?? "Ringan",
          wage: line.wage,
        });
      }
    }
    let summary;
    try {
      summary = totals(lines, data.discount);
    } catch (e) {
      throw new AppError((e as Error).message);
    }
    if (
      data.status === "PAID" &&
      data.method === "CASH" &&
      data.tendered < summary.total
    )
      throw new AppError("Uang diterima kurang dari total pembayaran.");
    const number = `YJ-${date.replaceAll("-", "")}-${data.requestKey.slice(0, 8).toUpperCase()}`;
    const sale = await tx.sale.create({
      data: {
        number,
        requestKey: data.requestKey,
        customer: data.customer,
        plate: data.plate,
        notes: data.notes,
        status: data.status,
        ...summary,
        method: data.method,
        tendered: data.method === "CASH" ? data.tendered : summary.total,
        userId,
        paidAt: data.status === "PAID" ? new Date() : null,
        lines: { create: lines },
      },
      include: { lines: true },
    });
    if (data.status === "PAID") {
      for (const line of sale.lines)
        if (
          line.mechanicId &&
          (await tx.wageDay.findUnique({
            where: { mechanicId_date: { mechanicId: line.mechanicId, date } },
          }))
        )
          throw new AppError(
            "Ongkos montir ini sudah diselesaikan hari ini. Hubungi pemilik sebelum menambah pekerjaan.",
            409,
          );
      await deductStock(tx, sale.lines, number);
      await tx.cashEntry.create({
        data: {
          kind: "INCOME",
          category: "Penjualan",
          description: `Nota ${number}`,
          amount: sale.total,
          date,
          method: sale.method,
          saleId: sale.id,
          recordedById: userId,
        },
      });
    }
    await audit(tx, userId, "CREATE_SALE", sale.id, `${number} ${data.status}`);
    return sale;
  }).catch(async (error: unknown) => {
    // Two simultaneous retries can race past the first read under MVCC.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const { sale } = await confirmSale(userId, {
        requestKey: data.requestKey,
      });
      if (sale) return sale;
    }
    throw error;
  });
}
export async function paySale(id: string, input: unknown, userId: string) {
  const data = z
    .object({
      method: z.enum(["CASH", "TRANSFER", "QRIS"]),
      tendered: z.coerce.number().int().min(0).max(1_000_000_000),
      expectedUpdatedAt: z.string().datetime().optional(),
    })
    .parse(input);
  return transaction(async (tx) => {
    const date = localDate();
    const sale = await tx.sale.findUnique({
      where: { id },
      include: { lines: true },
    });
    if (!sale) throw new AppError("Nota tidak ditemukan.", 404);
    if (sale.status === "PAID") return sale;
    if (
      data.expectedUpdatedAt &&
      sale.updatedAt.toISOString() !== data.expectedUpdatedAt
    )
      throw new AppError(
        "Nota sudah berubah. Buka kembali dan periksa rincian terbaru.",
        409,
      );
    if (sale.status !== "DRAFT" && sale.status !== "COMPLETED")
      throw new AppError("Nota ini tidak dapat dibayar.", 409);
    if (sale.lines.some((l) => l.kind === "service" && l.progress !== "DONE"))
      throw new AppError(
        "Tunggu seluruh pekerjaan servis selesai sebelum menerima pembayaran.",
        409,
      );
    await openCashDay(tx, date);
    for (const line of sale.lines)
      if (
        line.mechanicId &&
        (await tx.wageDay.findUnique({
          where: { mechanicId_date: { mechanicId: line.mechanicId, date } },
        }))
      )
        throw new AppError(
          "Ongkos montir ini sudah diselesaikan hari ini. Hubungi pemilik sebelum menambah pekerjaan.",
          409,
        );
    if (data.method === "CASH" && data.tendered < sale.total)
      throw new AppError("Uang diterima kurang dari total pembayaran.");
    await deductStock(tx, sale.lines, sale.number);
    const updated = await tx.sale.update({
      where: { id },
      data: {
        status: "PAID",
        paidAt: new Date(),
        lines: {
          updateMany: {
            where: { kind: "service" },
            data: { progress: "DONE" },
          },
        },
        method: data.method,
        tendered: data.method === "CASH" ? data.tendered : sale.total,
      },
      include: { lines: true },
    });
    await tx.cashEntry.create({
      data: {
        kind: "INCOME",
        category: "Penjualan",
        description: `Nota ${sale.number}`,
        amount: sale.total,
        date,
        method: data.method,
        saleId: id,
        recordedById: userId,
      },
    });
    await audit(tx, userId, "PAY_SALE", id, sale.number);
    return updated;
  });
}
export async function discardSale(id: string, userId: string) {
  return transaction(async (tx) => {
    const changed = await tx.sale.updateMany({
      where: { id, status: "DRAFT" },
      data: { status: "VOID" },
    });
    if (!changed.count)
      throw new AppError("Hanya draf yang dapat dibatalkan.", 409);
    await audit(
      tx,
      userId,
      "VOID_DRAFT",
      id,
      "Draf dibatalkan; stok tidak berubah",
    );
  });
}
export async function openServiceWork(
  mechanicId: string,
  pageInput: unknown,
  user: User,
) {
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .parse(pageInput ?? 1);
  const where = {
    mechanicId,
    kind: "service" as const,
    sale: { status: "DRAFT" as const },
    ...(user.role === "MECHANIC"
      ? { mechanic: { account: { id: user.id, status: "ACTIVE" as const } } }
      : {}),
  };
  const [count, rows] = await db.$transaction(
    [
      db.saleLine.count({ where }),
      db.saleLine.findMany({
        where,
        take: 10,
        skip: (page - 1) * 10,
        orderBy: [{ sale: { createdAt: "desc" } }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          progress: true,
          sale: { select: { id: true, number: true, plate: true } },
        },
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return { rows, count };
}

export async function advanceWork(id: string, body: unknown, user: User) {
  if (user.role === "CASHIER")
    throw new AppError(
      "Kemajuan servis dikelola pemilik atau montir bertugas.",
      403,
    );
  const { progress } = z
    .object({
      progress: z.enum(["PENDING", "IN_PROGRESS", "FINISHING", "DONE"]),
    })
    .strict()
    .parse(body);
  return transaction(async (tx) => {
    const changed = await tx.saleLine.updateMany({
      where: {
        id,
        kind: "service",
        sale: { status: "DRAFT" },
        progress: {
          in:
            progress === "IN_PROGRESS"
              ? ["PENDING"]
              : progress === "FINISHING"
                ? ["IN_PROGRESS"]
                : ["IN_PROGRESS", "FINISHING"],
        },
        ...(user.role === "MECHANIC"
          ? { mechanic: { account: { id: user.id, status: "ACTIVE" } } }
          : {}),
      },
      data: { progress },
    });
    if (!changed.count)
      throw new AppError(
        "Pekerjaan tidak tersedia untuk perubahan ini. Muat ulang daftar.",
        409,
      );
    await audit(tx, user.id, "SERVICE_PROGRESS", id, progress);
    if (progress === "DONE") {
      const { saleId } = await tx.saleLine.findUniqueOrThrow({
        where: { id },
        select: { saleId: true },
      });
      const done = await tx.sale.updateMany({
        where: {
          id: saleId,
          status: "DRAFT",
          lines: { none: { kind: "service", progress: { not: "DONE" } } },
        },
        data: { status: "COMPLETED" },
      });
      if (done.count)
        await audit(
          tx,
          user.id,
          "COMPLETE_SERVICE",
          saleId,
          "Semua pekerjaan servis selesai.",
        );
    }
    return { progress };
  });
}

export async function completeSale(id: string, userId: string) {
  return transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id },
      include: { lines: true },
    });
    if (!sale) throw new AppError("Nota tidak ditemukan.", 404);
    if (sale.status === "COMPLETED" || sale.status === "PAID") return sale;
    if (sale.status !== "DRAFT")
      throw new AppError("Nota dibatalkan tidak dapat diselesaikan.", 409);
    if (sale.lines.some((l) => l.kind === "service" && l.progress !== "DONE"))
      throw new AppError(
        "Selesaikan pekerjaan melalui antrean montir terlebih dahulu.",
        409,
      );
    const updated = await tx.sale.update({
      where: { id },
      data: {
        status: "COMPLETED",
        lines: {
          updateMany: {
            where: { kind: "service" },
            data: { progress: "DONE" },
          },
        },
      },
      include: { lines: true },
    });
    await audit(
      tx,
      userId,
      "COMPLETE_SERVICE",
      id,
      "Pekerjaan selesai; menunggu pembayaran",
    );
    return updated;
  });
}
export async function createMechanic(input: unknown, userId: string) {
  const data = mechanicSchema.parse(input);
  return transaction(async (tx) => {
    const mechanic = await tx.mechanic.create({ data });
    await audit(tx, userId, "CREATE_MECHANIC", mechanic.id, mechanic.name);
    return mechanic;
  });
}
export async function payWage(id: string, input: unknown, userId: string) {
  const { date, bonus, cycle } = z
    .object({
      date: dateSchema,
      cycle: z.enum(["DAILY", "WEEKLY", "MONTHLY"]).default("DAILY"),
      bonus: z.coerce.number().int().min(0).max(10000000),
    })
    .parse(input);
  const period = payrollPeriod(date, cycle);
  if (period.to > localDate())
    throw new AppError("Ongkos tidak dapat dibayar untuk tanggal mendatang.");
  return transaction(async (tx) => {
    await openCashDay(tx, localDate());
    const mechanic = await tx.mechanic.findFirst({
      where: { id, active: true },
    });
    if (!mechanic) throw new AppError("Montir tidak ditemukan.", 404);
    if (mechanic.payCycle !== cycle)
      throw new AppError(
        "Pilih siklus pembayaran sesuai pengaturan montir.",
        409,
      );
    if (
      await tx.wageDay.findFirst({
        where: { mechanicId: id, date: { gte: period.from, lte: period.to } },
      })
    )
      throw new AppError("Ongkos tanggal ini sudah dibayar.", 409);
    const earned = await tx.saleLine.aggregate({
      _sum: { wage: true },
      where: {
        mechanicId: id,
        sale: {
          status: "PAID",
          paidAt: {
            gte: dayBounds(period.from).gte,
            lt: dayBounds(period.to).lt,
          },
        },
      },
    });
    const payment = await tx.wagePayment.create({
      data: {
        mechanicId: id,
        date: period.to,
        periodStart: period.from,
        cycle,
        ...dailyWage(
          earned._sum.wage ?? 0,
          cycle === "DAILY"
            ? mechanic.dailyMinimum
            : cycle === "WEEKLY"
              ? mechanic.weeklyMinimum
              : mechanic.monthlyMinimum,
          bonus,
        ),
        days: { create: period.days.map((date) => ({ mechanicId: id, date })) },
      },
    });
    await tx.cashEntry.create({
      data: {
        kind: "EXPENSE",
        category: "Ongkos montir",
        description: `Ongkos ${mechanic.name} (${period.from} - ${period.to})`,
        amount: payment.total,
        date: localDate(),
        wageId: payment.id,
        recordedById: userId,
      },
    });
    await audit(tx, userId, "PAY_WAGE", payment.id, mechanic.name);
    return payment;
  });
}

export async function updateMechanic(
  id: string,
  input: unknown,
  userId: string,
) {
  const data = mechanicSchema
    .extend({ active: z.boolean().default(true) })
    .strict()
    .parse(input);
  return transaction(async (tx) => {
    const mechanic = await tx.mechanic.findUnique({ where: { id } });
    if (!mechanic) throw new AppError("Montir tidak ditemukan.", 404);
    if (
      !data.active &&
      (await tx.saleLine.count({
        where: {
          mechanicId: id,
          sale: { status: { in: ["DRAFT", "COMPLETED"] } },
        },
      }))
    )
      throw new AppError(
        "Selesaikan atau batalkan nota aktif montir sebelum menonaktifkan profil.",
        409,
      );
    const result = await tx.mechanic.update({ where: { id }, data });
    if (!data.active) {
      const account = await tx.user.findUnique({ where: { mechanicId: id } });
      if (account) {
        await tx.user.update({
          where: { id: account.id },
          data: { status: "DISABLED" },
        });
        await tx.session.deleteMany({ where: { userId: account.id } });
      }
    }
    await audit(tx, userId, "UPDATE_MECHANIC", id, data.name);
    return result;
  });
}
export async function createCash(input: unknown, userId: string) {
  const data = cashSchema.parse(input);
  if (data.date > localDate())
    throw new AppError("Gunakan tanggal hari ini atau sebelumnya.");
  if (["Penjualan", "Ongkos montir", "Pembelian stok"].includes(data.category))
    throw new AppError("Kategori ini dicatat otomatis melalui modul terkait.");
  return transaction(async (tx) => {
    await openCashDay(tx, data.date);
    const entry = await tx.cashEntry.create({
      data: { ...data, recordedById: userId },
    });
    await audit(tx, userId, "CREATE_CASH", entry.id, data.description);
    return entry;
  });
}
export async function closeCash(input: unknown, userId: string) {
  const { expectedCash, ...data } = z
    .object({
      date: dateSchema,
      counted: z.coerce.number().int().min(0).max(1_000_000_000),
      expectedCash: z.coerce.number().int().optional(),
      notes: z.string().trim().max(500),
    })
    .parse(input);
  if (data.date > localDate())
    throw new AppError("Kas tanggal mendatang tidak dapat ditutup.");
  return transaction(async (tx) => {
    await openCashDay(tx, data.date);
    if (expectedCash !== undefined && data.date !== localDate())
      throw new AppError(
        "Tanggal operasional berubah. Segarkan data dan hitung ulang kas hari ini.",
        409,
      );
    // Closing is a cumulative cash balance; transfers/QRIS never enter physical cash.
    const ledger = await tx.cashEntry.groupBy({
      by: ["kind"],
      where: { date: { lte: data.date }, method: "CASH" },
      _sum: { amount: true },
    });
    const expected = ledger.reduce(
      (n, row) => n + (row.kind === "INCOME" ? 1 : -1) * (row._sum.amount ?? 0),
      0,
    );
    if (expectedCash !== undefined && expectedCash !== expected)
      throw new AppError(
        "Saldo tunai berubah. Segarkan data dan hitung kembali uang fisik sebelum menutup kas.",
        409,
      );
    const close = await tx.cashClose.create({
      data: { ...data, expected, difference: data.counted - expected },
    });
    await audit(tx, userId, "CLOSE_CASH", close.id, data.date);
    return close;
  });
}
export async function snapshot(
  role: string,
  userId?: string,
  view: "detail" | "workspace" = "detail",
) {
  const today = localDate();
  const canReadFinance = role !== "MECHANIC";
  const owner = role === "OWNER";
  const cashScope = owner
    ? {}
    : role === "CASHIER" && userId
      ? { recordedById: userId }
      : { id: "" };
  // Resolve the mechanic assignment inside the same RepeatableRead snapshot
  // as both the staff list and its workload, without a preliminary user query.
  const ownMechanic: Prisma.MechanicWhereInput | undefined = canReadFinance
    ? undefined
    : userId
      ? { account: { is: { id: userId, role: "MECHANIC", status: "ACTIVE" } } }
      : { id: { in: [] } };
  const days = Array.from({ length: 7 }, (_, index) => {
    const d = new Date(today + "T12:00:00+07:00");
    d.setUTCDate(d.getUTCDate() - 6 + index);
    return localDate(d);
  });
  // Prisma promises are lazy. Only queries included in the selected batch run.
  // The workspace reads movements, cash entries and wages from paged histories.
  const common = [
    db.product.findMany({
      where: { active: true, ...(owner ? {} : { needsReview: false }) },
      orderBy: { sku: "asc" },
      include: {
        movements:
          view === "detail" && canReadFinance
            ? { take: 20, orderBy: { createdAt: "desc" } }
            : false,
      },
    }),
    db.mechanic.findMany({
      where: {
        ...(role === "OWNER" ? {} : { active: true }),
        ...ownMechanic,
      },
      orderBy: { name: "asc" },
      include: {
        wages:
          view === "detail" && role !== "CASHIER"
            ? { take: 60, orderBy: { date: "desc" } }
            : false,
        lines: {
          where: {
            sale: { status: "PAID", paidAt: dayBounds(today) },
          },
          include: {
            sale: {
              select: { number: true, customer: true, paidAt: true },
            },
          },
        },
      },
    }),
    db.workshopSettings.findUnique({
      where: { id: "workshop" },
      omit: { photoData: true },
    }),
    db.saleLine.groupBy({
      by: ["mechanicId", "progress"],
      where: {
        kind: "service",
        sale: { status: "DRAFT" },
        progress: { not: "DONE" },
        ...(ownMechanic && { mechanic: { is: ownMechanic } }),
      },
      _count: { _all: true },
    }),
  ] as const;
  const finance = [
    db.sale.findMany({
      take: 20,
      orderBy: { createdAt: "desc" },
      include: { lines: true },
    }),
    db.cashClose.findMany({
      where: owner ? {} : { date: today },
      orderBy: { date: "desc" },
      take: owner ? 30 : 1,
    }),
    db.cashEntry.groupBy({
      by: ["kind", "method"],
      where: cashScope,
      _sum: { amount: true },
    }),
  ] as const;
  const daily = db.$queryRaw<
    Array<{ date: string; revenue: number; count: number }>
  >`
    SELECT to_char(("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS date,
           SUM("total")::double precision AS revenue, COUNT(*)::integer AS count
    FROM "Sale"
    WHERE "status" = 'PAID' AND ${owner}
      AND "paidAt" >= (${dayBounds(days[0]).gte.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND "paidAt" < (${dayBounds(today).lt.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    GROUP BY 1 ORDER BY 1
  `;
  const entries = db.cashEntry.findMany({
    where: cashScope,
    take: 200,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  // Keep all reads in one consistent MVCC snapshot, including the aggregates.
  const options = { isolationLevel: "RepeatableRead" } as const;
  const [
    products,
    mechanics,
    settings,
    workCounts,
    sales = [],
    closes = [],
    cashTotals = [],
    dailyTotals = [],
    cash = [],
  ] = await (!canReadFinance
    ? db.$transaction([...common], options)
    : view === "detail"
      ? db.$transaction([...common, ...finance, daily, entries], options)
      : owner
        ? db.$transaction([...common, ...finance, daily], options)
        : db.$transaction([...common, ...finance], options));
  const workloads = new Map<
    string,
    { waiting: number; working: number; finishing: number }
  >();
  for (const row of workCounts) {
    if (!row.mechanicId || !row.progress) continue;
    const load = workloads.get(row.mechanicId) ?? {
      waiting: 0,
      working: 0,
      finishing: 0,
    };
    if (row.progress === "PENDING") load.waiting += row._count._all;
    if (row.progress === "IN_PROGRESS") load.working += row._count._all;
    if (row.progress === "FINISHING") load.finishing += row._count._all;
    workloads.set(row.mechanicId, load);
  }
  const staff = mechanics.map((m) => ({
    ...m,
    wages: m.wages ?? [],
    workload: workloads.get(m.id) ?? { waiting: 0, working: 0, finishing: 0 },
  }));
  return {
    settings: {
      photoVersion: 0,
      ...settingsDefaults,
      ...(settings ?? {}),
      streamlitUrl: owner
        ? (settings?.streamlitUrl ?? settingsDefaults.streamlitUrl)
        : "",
    },
    cashSummary: {
      balance: cashTotals.reduce(
        (n, row) =>
          n + (row.kind === "INCOME" ? 1 : -1) * (row._sum.amount ?? 0),
        0,
      ),
      cashBalance: cashTotals
        .filter((row) => row.method === "CASH")
        .reduce(
          (n, row) =>
            n + (row.kind === "INCOME" ? 1 : -1) * (row._sum.amount ?? 0),
          0,
        ),
    },
    products: products.map((p) =>
      role === "MECHANIC" ? { ...p, buyPrice: 0, movements: [] } : p,
    ),
    sales,
    mechanics:
      role === "CASHIER"
        ? staff.map((m) => ({
            ...m,
            wages: [],
            dailyMinimum: 0,
            weeklyMinimum: 0,
            monthlyMinimum: 0,
            lines: m.lines.map((line) => ({ ...line, wage: 0 })),
          }))
        : canReadFinance
          ? staff
          : staff.map((m) => ({
              ...m,
              lines: m.lines.map((line) => ({
                ...line,
                price: 0,
                cost: 0,
                subtotal: 0,
                sale: { ...line.sale, customer: "Pelanggan bengkel" },
              })),
            })),
    cash,
    closes: owner
      ? closes
      : closes
          .filter((c) => c.date === today)
          .map((c) => ({
            ...c,
            expected: 0,
            counted: 0,
            difference: 0,
            notes: "",
          })),
    dailySales: owner
      ? days.map(
          (date) =>
            dailyTotals.find((row) => row.date === date) ?? {
              date,
              revenue: 0,
              count: 0,
            },
        )
      : [],
    today,
    demo: process.env.DEMO_DATA === "true",
  };
}
