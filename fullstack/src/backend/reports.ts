import ExcelJS from "exceljs";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { csvCell } from "../lib/business";
import { money } from "../lib/format";
import { cashFilterSchema, cashWhere, type CashFilter } from "./history";
import { AppError } from "../lib/errors";

export type ReportRow = {
  date: string;
  description: string;
  category: string;
  method: string;
  kind: string;
  amount: number;
};
export type CashReport = {
  name: string;
  filter: CashFilter;
  rows: ReportRow[];
};
export const REPORT_LIMIT = 10000;
const labels = [
  "Tanggal",
  "Keterangan",
  "Kategori",
  "Metode",
  "Pemasukan (Rp)",
  "Pengeluaran (Rp)",
];
const rowValues = (r: ReportRow) => [
  r.date,
  r.description,
  r.category,
  r.method === "CASH" ? "Tunai" : r.method,
  r.kind === "INCOME" ? r.amount : 0,
  r.kind === "EXPENSE" ? r.amount : 0,
];
export function reportTotals(rows: ReportRow[]) {
  return rows.reduce(
    (sum, row) => {
      if (row.kind !== "INCOME" && row.kind !== "EXPENSE")
        throw new AppError("Jenis arus kas tidak valid.");
      if (!Number.isSafeInteger(row.amount) || row.amount < 0)
        throw new AppError("Nominal laporan tidak valid.");
      sum[row.kind === "INCOME" ? "income" : "expense"] += row.amount;
      if (
        !Number.isSafeInteger(sum.income) ||
        !Number.isSafeInteger(sum.expense)
      )
        throw new AppError("Total laporan melampaui batas aman.");
      return sum;
    },
    { income: 0, expense: 0 },
  );
}
function filterDescription(filter: CashFilter) {
  return `${filter.from} - ${filter.to} | ${filter.kind === "all" ? "Semua arus kas" : filter.kind === "INCOME" ? "Pemasukan" : "Pengeluaran"} | ${filter.method === "all" ? "Semua metode" : filter.method}${filter.category ? ` | Kategori: ${filter.category}` : ""}${filter.query ? ` | Pencarian: ${filter.query}` : ""}`;
}
function assertBound(rows: ReportRow[]) {
  if (rows.length > REPORT_LIMIT)
    throw new AppError(
      `Laporan melebihi ${REPORT_LIMIT.toLocaleString("id-ID")} transaksi. Persempit rentang tanggal atau filter.`,
      400,
    );
}

export async function cashSpreadsheet(report: CashReport) {
  assertBound(report.rows);
  const { income, expense } = reportTotals(report.rows);
  const book = new ExcelJS.Workbook();
  book.creator = "YONK JAYA";
  const sheet = book.addWorksheet("Buku kas", {
    views: [{ state: "frozen", ySplit: 8 }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  sheet.columns = [14, 52, 25, 16, 23, 23].map((width) => ({ width }));
  sheet.mergeCells("A1:F1");
  sheet.getCell("A1").value = report.name;
  sheet.getRow(1).height = 30;
  sheet.getCell("A1").font = {
    name: "Calibri",
    bold: true,
    size: 20,
    color: { argb: "FF31216D" },
  };
  sheet.mergeCells("A2:F2");
  sheet.getCell("A2").value = "Laporan buku kas";
  sheet.mergeCells("A3:F3");
  sheet.getCell("A3").value = filterDescription(report.filter);
  sheet.getCell("A3").alignment = { wrapText: true, vertical: "middle" };
  sheet.getRow(3).height = 38;
  for (const [i, title, value] of [
    [4, "Total pemasukan", income],
    [5, "Total pengeluaran", expense],
    [6, "Arus kas bersih", income - expense],
  ] as const) {
    sheet.mergeCells(i, 1, i, 4);
    sheet.getCell(i, 1).value = title;
    sheet.mergeCells(i, 5, i, 6);
    sheet.getCell(i, 5).value = value;
    sheet.getCell(i, 5).numFmt = '"Rp"#,##0;[Red]("Rp"#,##0)';
    sheet.getRow(i).font = { bold: true };
  }
  sheet.getRow(8).values = labels;
  sheet.getRow(8).height = 25;
  sheet.getRow(8).eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF48327D" },
    };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  for (const [index, row] of report.rows.entries()) {
    // Text is assigned as a string, never as an Excel formula or hyperlink object.
    const added = sheet.addRow(rowValues(row));
    added.alignment = { vertical: "top", wrapText: true };
    added.height = Math.max(
      28,
      Math.ceil(row.description.length / 48) * 15 + 8,
    );
    for (const column of [5, 6])
      added.getCell(column).numFmt = '#,##0;[Red](#,##0);"-"';
    if (index % 2 === 0)
      added.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF4F1FA" },
        };
      });
  }
  sheet.autoFilter = {
    from: { row: 8, column: 1 },
    to: { row: 8 + report.rows.length, column: 6 },
  };
  sheet.pageSetup.printTitlesRow = "8:8";
  sheet.headerFooter.oddFooter =
    "&LArus kas bukan laba bersih.&RHalaman &P / &N";
  // Reconcile against the exact same permission-scoped rows as the book.
  const methods = new Map<string, ReportRow[]>();
  for (const row of report.rows) {
    const group = methods.get(row.method);
    if (group) group.push(row);
    else methods.set(row.method, [row]);
  }
  const summary = book.addWorksheet("Rekap per metode", {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true },
    views: [{ state: "frozen", ySplit: 4 }],
  });
  summary.columns = [22, 16, 26, 26, 26].map((width) => ({ width }));
  summary.mergeCells("A1:E1");
  summary.getCell("A1").value = report.name;
  summary.getCell("A1").font = sheet.getCell("A1").font;
  summary.getRow(1).height = 30;
  summary.mergeCells("A2:E2");
  summary.getCell("A2").value = filterDescription(report.filter);
  summary.getCell("A2").alignment = { wrapText: true, vertical: "middle" };
  summary.getRow(2).height = 46;
  summary.getRow(4).values = [
    "Metode", "Transaksi", "Masuk (Rp)", "Keluar (Rp)", "Arus bersih (Rp)",
  ];
  summary.getRow(4).height = 25;
  summary.getRow(4).eachCell((cell) => { cell.style = sheet.getCell("A8").style; });
  for (const [method, entries] of [...methods].sort(([a], [b]) => a.localeCompare(b))) {
    const totals = reportTotals(entries);
    summary.addRow([
      method === "CASH" ? "Tunai" : method === "TRANSFER" ? "Transfer" : method,
      entries.length, totals.income, totals.expense, totals.income - totals.expense,
    ]);
  }
  const total = summary.addRow(["Total", report.rows.length, income, expense, income - expense]);
  total.font = { bold: true, color: { argb: "FF31216D" } };
  for (let i = 5; i <= total.number; i++) {
    summary.getRow(i).height = 21;
    for (const col of [3, 4, 5])
      summary.getCell(i, col).numFmt = '"Rp"#,##0;[Red]("Rp"#,##0)';
  }
  summary.mergeCells(total.number + 2, 1, total.number + 2, 5);
  const hint = summary.getCell(total.number + 2, 1);
  hint.value = "Rekap mengikuti filter saat ekspor. Filter tambahan di lembar Buku kas tidak mengubah rekap. Cocokkan kolom Masuk dengan penerimaan sebelum biaya bank.";
  hint.alignment = { wrapText: true, vertical: "middle" };
  summary.getRow(total.number + 2).height = 40;
  const note = book.addWorksheet("Keterangan");
  note.columns = [{ width: 115 }];
  note.addRow([
    "Sumber: buku kas operasional PostgreSQL, sesuai filter laporan.",
  ]);
  note.addRow([
    "Arus kas bersih adalah pemasukan dikurangi pengeluaran dan bukan laba bersih.",
  ]);
  note.addRow([
    `${report.rows.length} transaksi; mata uang rupiah, tanpa pembulatan tambahan.`,
  ]);
  return new Uint8Array(await book.xlsx.writeBuffer());
}

let fontBytes: Promise<Uint8Array> | undefined;
export async function cashPdf(report: CashReport) {
  assertBound(report.rows);
  const { income, expense } = reportTotals(report.rows);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Laporan buku kas - ${report.name}`);
  pdf.setAuthor("YONK JAYA");
  pdf.registerFontkit(fontkit);
  fontBytes ??= readFile(
    join(process.cwd(), "public", "fonts", "report-sans.ttf"),
  );
  const font = await pdf.embedFont(await fontBytes, { subset: true });
  const glyphs = new Set(font.getCharacterSet());
  // Preserve unsupported characters as explicit codepoints instead of throwing or hiding data.
  const text = (value: unknown) =>
    Array.from(String(value).replace(/[\r\n\t]+/g, " "))
      .map((c) =>
        glyphs.has(c.codePointAt(0)!)
          ? c
          : `[U+${c.codePointAt(0)!.toString(16).toUpperCase()}]`,
      )
      .join("");
  const widthsCache = new Map<string, number>();
  const measure = (value: string, size: number) => {
    const key = `${size}:${value}`;
    let width = widthsCache.get(key);
    if (width === undefined) {
      width = font.widthOfTextAtSize(value, size);
      widthsCache.set(key, width);
    }
    return width;
  };
  const wrap = (value: unknown, width: number, size = 8) => {
    const lines: string[] = [];
    let line = "";
    let occupied = 0;
    const space = measure(" ", size);
    for (const word of text(value).split(/\s+/)) {
      const wordWidth = measure(word, size);
      if (wordWidth <= width) {
        if (line && occupied + space + wordWidth > width - 2) {
          lines.push(line);
          line = "";
          occupied = 0;
        }
        if (line) {
          line += " ";
          occupied += space;
        }
        line += word;
        occupied += wordWidth;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
        occupied = 0;
      }
      for (const char of word) {
        const charWidth = measure(char, size);
        if (line && occupied + charWidth > width - 2) {
          lines.push(line);
          line = "";
          occupied = 0;
        }
        line += char;
        occupied += charWidth;
      }
    }
    lines.push(line.trimEnd());
    return lines;
  };
  const color = rgb(0.18, 0.13, 0.32),
    muted = rgb(0.32, 0.32, 0.39),
    purple = rgb(0.28, 0.2, 0.49);
  const widths = [66, 282, 112, 64, 127, 127];
  let page: PDFPage;
  let y = 0;
  function begin() {
    page = pdf.addPage([842, 595]);
    let titleY = 553;
    for (const line of wrap(report.name, 778, 17)) {
      page.drawText(line, { x: 32, y: titleY, size: 17, font, color });
      titleY -= 22;
    }
    page.drawText("Laporan buku kas", {
      x: 32,
      y: titleY,
      size: 11,
      font,
      color: muted,
    });
    let summaryY = titleY - 20;
    for (const line of wrap(filterDescription(report.filter), 778, 8)) {
      page.drawText(line, { x: 32, y: summaryY, size: 8, font, color: muted });
      summaryY -= 12;
    }
    page.drawText(
      text(
        `Masuk ${money(income)}   |   Keluar ${money(expense)}   |   Arus kas ${money(income - expense)}   |   ${report.rows.length} transaksi`,
      ),
      { x: 32, y: summaryY - 8, size: 9, font, color },
    );
    y = summaryY - 46;
    page.drawRectangle({ x: 32, y, width: 778, height: 24, color: purple });
    let x = 32;
    labels.forEach((label, i) => {
      page.drawText(label, {
        x: x + 6,
        y: y + 8,
        size: 8,
        font,
        color: rgb(1, 1, 1),
      });
      x += widths[i];
    });
    y -= 6;
  }
  begin();
  report.rows.forEach((row, index) => {
    const values = rowValues(row);
    const cells = values.map((v, i) =>
      wrap(i > 3 ? Number(v).toLocaleString("id-ID") : v, widths[i] - 12),
    );
    const height = Math.max(
      25,
      Math.max(...cells.map((c) => c.length)) * 12 + 12,
    );
    if (y - height < 46) begin();
    if (index % 2 === 0)
      page.drawRectangle({
        x: 32,
        y: y - height,
        width: 778,
        height,
        color: rgb(0.96, 0.95, 0.98),
      });
    let x = 32;
    cells.forEach((lines, i) => {
      lines.forEach((line, j) => {
        const lineX =
          i > 3 ? x + widths[i] - 6 - font.widthOfTextAtSize(line, 8) : x + 6;
        page.drawText(line, {
          x: lineX,
          y: y - 14 - j * 12,
          size: 8,
          font,
          color,
        });
      });
      x += widths[i];
    });
    y -= height;
  });
  if (!report.rows.length)
    page!.drawText("Belum ada transaksi sesuai filter ini.", {
      x: 38,
      y: y - 24,
      size: 10,
      font,
      color: muted,
    });
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText("Sumber: buku kas operasional. Arus kas bukan laba bersih.", {
      x: 32,
      y: 23,
      font,
      size: 8,
      color: muted,
    });
    p.drawText(`Halaman ${i + 1} / ${pages.length}`, {
      x: 720,
      y: 23,
      font,
      size: 8,
      color: muted,
    });
  });
  return pdf.save();
}

export async function exportCash(query: Record<string, string>) {
  const filter = cashFilterSchema.parse(query);
  const format = z
    .enum(["pdf", "xlsx", "csv"])
    .default("csv")
    .parse(query.format);
  const { db } = await import("./db");
  const { getSettings } = await import("./settings");
  const [rows, settings] = await Promise.all([
    db.cashEntry.findMany({
      where: cashWhere(filter),
      orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      take: REPORT_LIMIT + 1,
    }),
    getSettings(),
  ]);
  assertBound(rows);
  const report = { name: settings.name, filter, rows };
  const body =
    format === "pdf"
      ? await cashPdf(report)
      : format === "xlsx"
        ? await cashSpreadsheet(report)
        : new TextEncoder().encode(
            "\uFEFF" +
              [labels, ...rows.map(rowValues)]
                .map((row) => row.map(csvCell).join(","))
                .join("\r\n"),
          );
  const contentType =
    format === "pdf"
      ? "application/pdf"
      : format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv; charset=utf-8";
  return {
    body,
    contentType,
    filename: `yonk-jaya-kas-${filter.from}-${filter.to}.${format}`,
  };
}
