import type { Prisma, Role } from "@/generated/prisma/client";
import { setSystemActor, withRowActor } from "./row-access";
import { money } from "../lib/format";

type Event = {
  id: string;
  userId: string;
  action: string;
  entity: string;
  detail: string;
};

/** Recipients are decided by application policy, never by generated model text. */
export async function publishOperationalEvent(
  tx: Prisma.TransactionClient,
  event: Event,
) {
  let category = "pengaturan";
  let title = "Pengaturan diperbarui";
  let body = event.detail;
  let severity = "info";
  let href: string | undefined;
  let roles: Role[] = ["OWNER"];
  let stockProductId: string | undefined;
  let mechanicId: string | undefined;
  if (/PRODUCT|STOCK/.test(event.action)) {
    category = "stok";
    roles = ["OWNER", "CASHIER", "MECHANIC"];
    const product = await tx.product.findUnique({
      where: { id: event.entity },
    });
    if (!product) return;
    if (product.needsReview) roles = ["OWNER"];
    if (product.active && !product.needsReview) stockProductId = product.id;
    title =
      event.action === "ARCHIVE_PRODUCT"
        ? "Barang diarsipkan"
        : event.action === "CREATE_PRODUCT"
          ? "Barang ditambahkan"
          : event.action === "RECEIVE_STOCK"
            ? "Stok diterima"
            : event.action === "MOVE_PRODUCT"
              ? "Lokasi barang berubah"
              : "Data barang diperbarui";
    body = `${product.name}: ${product.stock} ${product.unit}, lokasi ${product.location}.`;
    if (product.active && product.stock <= product.minStock) {
      severity = product.stock === 0 ? "danger" : "warning";
      body +=
        product.stock === 0
          ? " Stok habis. Periksa kebutuhan pengadaan."
          : " Stok menipis. Periksa kebutuhan pengadaan.";
    }
  } else if (event.action === "SERVICE_PROGRESS") {
    const line = await tx.saleLine.findUnique({
      where: { id: event.entity },
      select: {
        name: true,
        mechanicId: true,
        sale: { select: { id: true, number: true } },
      },
    });
    if (!line) return;
    category = "montir";
    mechanicId = line.mechanicId ?? undefined;
    roles = mechanicId
      ? ["OWNER", "CASHIER", "MECHANIC"]
      : ["OWNER", "CASHIER"];
    title =
      event.detail === "DONE"
        ? "Pekerjaan servis selesai"
        : event.detail === "FINISHING"
          ? "Pekerjaan servis hampir selesai"
          : event.detail === "PENDING"
            ? "Pekerjaan kembali ke antrean"
            : "Pekerjaan servis dimulai";
    href =
      "/montir?montir=" +
      encodeURIComponent(line.mechanicId ?? "") +
      "#pekerjaan";
    body = line.name + " pada nota " + line.sale.number + ".";
  } else if (/SALE|SERVICE|DRAFT/.test(event.action)) {
    category = "kasir";
    roles = ["OWNER", "CASHIER"];
    title =
      event.action === "PAY_SALE"
        ? "Nota berhasil dilunasi"
        : event.action === "VOID_DRAFT"
          ? "Draf dibatalkan"
          : event.action === "COMPLETE_SERVICE"
            ? "Servis selesai, menunggu pembayaran"
            : "Nota baru tercatat";
    const sale = await tx.sale.findUnique({
      where: { id: event.entity },
      include: { lines: true },
    });
    if (!sale) return;
    href = "/kasir?nota=" + encodeURIComponent(sale.id);
    if (event.action === "CREATE_SALE" && sale.status === "DRAFT") {
      for (const id of new Set(
        sale.lines.flatMap((l) =>
          l.kind === "service" && l.mechanicId ? [l.mechanicId] : [],
        ),
      )) {
        const names = sale.lines
          .filter((l) => l.mechanicId === id && l.kind === "service")
          .map((l) => l.name);
        await deliver(
          tx,
          event.id + ":assignment:" + id,
          {
            category: "montir",
            title: "Tugas servis baru",
            body: `${names.slice(0, 2).join(", ")}${names.length > 2 ? " dan " + (names.length - 2) + " jasa lainnya" : ""} pada nota ${sale.number}${sale.plate ? " (" + sale.plate + ")" : ""}.`,
            severity: "info",
          },
          ["OWNER", "MECHANIC"],
          id,
          undefined,
          "/montir?montir=" + encodeURIComponent(id) + "#pekerjaan",
        );
      }
    }
    body = `${sale.number}, total ${money(sale.total)}. Status: ${sale.status === "PAID" ? "lunas" : sale.status === "COMPLETED" ? "selesai" : sale.status === "VOID" ? "dibatalkan" : "draf"}.`;
    severity = sale.status === "PAID" ? "success" : "info";
    if (sale.status === "PAID") {
      const low = await tx.product.findMany({
        where: {
          needsReview: false,
          id: {
            in: sale.lines.flatMap((l) => (l.productId ? [l.productId] : [])),
          },
        },
      });
      for (const p of low.filter((p) => p.stock <= p.minStock)) {
        await deliver(
          tx,
          event.id + ":stock:" + p.id,
          {
            category: "stok",
            title: p.stock === 0 ? "Stok barang habis" : "Stok barang menipis",
            body: `${p.name}: ${p.stock} ${p.unit} tersisa di ${p.location}. Periksa stok fisik dan kebutuhan pengadaan.`,
            severity: p.stock === 0 ? "danger" : "warning",
          },
          ["OWNER", "CASHIER", "MECHANIC"],
          undefined,
          p.id,
        );
      }
    }
  } else if (event.action === "PAY_WAGE") {
    category = "montir";
    const wage = await tx.wagePayment.findUnique({
      where: { id: event.entity },
      include: { mechanic: true },
    });
    if (!wage) return;
    mechanicId = wage.mechanicId;
    roles = ["OWNER", "MECHANIC"];
    title = "Pembayaran ongkos telah dicatat";
    body = `${wage.mechanic.name}, periode ${wage.periodStart} sampai ${wage.date}: ${money(wage.total)}.`;
    severity = "success";
  } else if (event.action === "CREATE_CASH" || event.action === "CLOSE_CASH") {
    category = "keuangan";
    roles = ["OWNER", "CASHIER"];
    title =
      event.action === "CLOSE_CASH"
        ? "Kas telah ditutup"
        : "Transaksi kas tercatat";
    body =
      event.action === "CLOSE_CASH"
        ? `Kas periode ${event.detail} sudah ditutup. Catat transaksi berikutnya pada periode yang terbuka.`
        : event.detail;
    severity = "success";
  } else if (
    event.action === "CREATE_MECHANIC" ||
    event.action === "UPDATE_MECHANIC"
  ) {
    category = "montir";
    title = "Data montir diperbarui";
  }
  await deliver(
    tx,
    event.id,
    { category, title, body, severity },
    roles,
    mechanicId,
    stockProductId,
    href,
    event.action === "CREATE_CASH" ? event.userId : undefined,
  );
}

export async function deliver(
  tx: Prisma.TransactionClient,
  eventKey: string,
  content: { category: string; title: string; body: string; severity: string },
  roles: Role[],
  mechanicId?: string,
  stockProductId?: string,
  href?: string,
  cashierId?: string,
) {
  await setSystemActor(tx);
  const users = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { in: roles },
      ...(cashierId && {
        AND: [{ OR: [{ role: "OWNER" }, { id: cashierId }] }],
      }),
      ...(mechanicId
        ? { OR: [{ role: { not: "MECHANIC" } }, { mechanicId }] }
        : {}),
    },
    select: { id: true, role: true, mechanicId: true },
  });
  await tx.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      eventKey,
      ...content,
      href: href ?? `/${content.category}`,
    })),
    skipDuplicates: true,
  });
  if (
    (process.env.MODEL_EXECUTABLE ||
      (process.env.MODEL_SERVICE_URL && stockProductId)) &&
    (await tx.modelJob.count({
      where: { status: { in: ["PENDING", "RUNNING"] } },
    })) < 1000
  ) {
    await tx.modelJob.createMany({
      data: users.map((u) => ({
        userId: u.id,
        eventKey,
        input: {
          version: "1",
          actor: { role: u.role, mechanicId: u.mechanicId },
          event: content,
          ...(stockProductId && { productId: stockProductId }),
        },
      })),
      skipDuplicates: true,
    });
  }
}

export async function inbox(userId: string) {
  return withRowActor(userId, async (tx) => {
    const [items, unread] = await Promise.all([
      tx.notification.findMany({
        where: { userId },
        take: 100,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      tx.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, unread };
  });
}

export async function markNotificationsRead(userId: string, id?: string) {
  return withRowActor(userId, (tx) =>
    tx.notification.updateMany({
      where: { userId, readAt: null, ...(id ? { id } : {}) },
      data: { readAt: new Date() },
    }),
  );
}
