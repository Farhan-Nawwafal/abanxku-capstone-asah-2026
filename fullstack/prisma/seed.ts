import "dotenv/config";
import { randomUUID } from "node:crypto";
import products from "../data/demo-products.json";
import { db } from "../src/backend/db";
import { hashPassword } from "../src/backend/password";
import { createSale } from "../src/backend/services";
import { localDate } from "../src/lib/format";
import {
  loginSchema,
  newPasswordSchema,
  productSchema,
} from "../src/lib/schemas";

async function main() {
  const email = loginSchema.shape.email.safeParse(process.env.SEED_ADMIN_EMAIL);
  const password = newPasswordSchema.safeParse(process.env.SEED_ADMIN_PASSWORD);
  if (!email.success)
    throw new Error("Isi SEED_ADMIN_EMAIL dengan alamat email yang valid.");
  if (!password.success)
    throw new Error("SEED_ADMIN_PASSWORD: " + password.error.issues[0].message);
  const admin = await db.user.upsert({
    where: { email: email.data },
    update: {},
    create: {
      name: process.env.SEED_ADMIN_NAME || "Pemilik Bengkel",
      email: email.data,
      passwordHash: await hashPassword(password.data),
      role: "OWNER",
      status: "ACTIVE",
    },
  });
  if (admin.role !== "OWNER" || admin.status !== "ACTIVE")
    throw new Error(
      "Email tersebut sudah terdaftar dan bukan milik akun pemilik aktif. Periksa akun sebelum menyiapkan bengkel.",
    );
  if (process.env.DEMO_DATA !== "true") {
    console.log("Akun pemilik disiapkan. Data demo tidak dimuat.");
    return;
  }
  if (await db.product.count()) {
    console.log(
      "Data sudah tersedia. Seed tidak menimpa data atau kata sandi.",
    );
    return;
  }
  const catalog = products.flatMap((p) => {
    const parsed = productSchema.safeParse({
      sku: p.kode_barang,
      name: p.nama,
      category: p.kategori,
      location: p.lokasi,
      buyPrice: p.harga_beli,
      sellPrice: p.harga_jual,
      stock: p.stok_awal,
      minStock: p.stok_minimum,
      unit: p.kategori === "Oli" ? "botol" : "pcs",
    });
    if (!parsed.success) {
      console.warn(
        `Katalog demo melewati ${p.kode_barang}: ${parsed.error.issues[0].message}`,
      );
      return [];
    }
    return [{ id: p.id, ...parsed.data }];
  });
  await db.$transaction(async (tx) => {
    await tx.product.createMany({ data: catalog });
    await tx.stockMovement.createMany({
      data: catalog.map((p) => ({
        productId: p.id,
        kind: "INITIAL",
        quantity: p.stock,
        stockAfter: p.stock,
        note: "Saldo awal demo dari stok_awal dataset sintetis; bukan rekonstruksi saldo historis",
      })),
    });
    await tx.mechanic.createMany({
      data: [
        {
          id: "demo-asep",
          name: "Asep Saepudin",
          specialty: "Servis umum & mesin",
        },
        {
          id: "demo-ujang",
          name: "Ujang Hermawan",
          specialty: "CVT & transmisi",
        },
        { id: "demo-rian", name: "Rian Permana", specialty: "Kelistrikan" },
        { id: "demo-yoga", name: "Yoga Pratama", specialty: "Ban & kaki-kaki" },
        { id: "demo-deni", name: "Deni Ramdhani", specialty: "Servis umum" },
        { id: "demo-iwan", name: "Iwan Gunawan", specialty: "Mesin & bubut" },
      ],
    });
    await tx.cashEntry.create({
      data: {
        kind: "INCOME",
        category: "Modal masuk",
        description: "Saldo kas awal simulasi demo",
        amount: 1000000,
        date: localDate(),
      },
    });
  });
  const available = await db.product.findMany({
    where: { stock: { gte: 8 } },
    take: 12,
    orderBy: { sku: "asc" },
  });
  const customers = [
    "Budi Santoso",
    "Rina Marlina",
    "Agus Setiawan",
    "Siti Nurhaliza",
    "Dedi Kurniawan",
    "Rizky Pratama",
  ];
  for (let i = 0; i < customers.length; i++) {
    const p = available[i];
    const sale = await createSale(
      {
        requestKey: randomUUID(),
        customer: customers[i],
        plate: `D ${1200 + i * 123} YJ`,
        notes: "Transaksi simulasi untuk demonstrasi capstone",
        discount: 0,
        status: i < 4 ? "PAID" : "DRAFT",
        method: "CASH",
        tendered: 1000000,
        lines: [
          {
            productId: p.id,
            name: p.name,
            kind: "product",
            quantity: 1,
            price: p.sellPrice,
            wage: 0,
          },
          {
            name: "Servis ringan",
            kind: "service",
            quantity: 1,
            price: 50000,
            wage: 25000,
            mechanicId: i % 2 === 0 ? "demo-asep" : "demo-ujang",
            difficulty: "Ringan",
          },
        ],
      },
      admin.id,
    );
    console.log(`Nota demo ${i + 1}: ${sale.status}`);
  }
  console.log(
    `Seed selesai: ${catalog.length} produk sintetis, 6 montir, 6 nota simulasi. Kredensial tidak dicetak.`,
  );
}
main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : "Seed gagal");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
