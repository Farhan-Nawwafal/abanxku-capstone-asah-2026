import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { money } from "../src/lib/format";
import { PDFDocument } from "pdf-lib";
import {
  cashSpreadsheet,
  cashPdf,
  reportTotals,
  type CashReport,
} from "../src/backend/reports";

const report: CashReport = {
  name: "Bengkel Uji",
  filter: {
    from: "2026-01-01",
    to: "2026-12-31",
    kind: "all",
    method: "all",
    query: "",
    category: "",
  },
  rows: [
    {
      date: "2026-12-04",
      description: '=HYPERLINK("https://example.test","Klik")',
      category: "Penjualan",
      kind: "INCOME",
      amount: 125000,
      method: "CASH",
    },
    {
      date: "2026-12-04",
      description: "Pembelian perlengkapan",
      category: "Operasional",
      kind: "EXPENSE",
      amount: 35000,
      method: "TRANSFER",
    },
  ],
};

test("rupiah writes the symbol next to whole amounts, including refunds", () => {
  assert.equal(money(0), "Rp0");
  assert.equal(money(6000), "Rp6.000");
  assert.equal(money(-1250000), "-Rp1.250.000");
  assert.equal(money(1249.8), "Rp1.250");
});

test("spreadsheet keeps rupiah numeric and user content as text, not formulas", async () => {
  const file = await cashSpreadsheet(report);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(file) as unknown as ExcelJS.Buffer);
  assert.deepEqual(book.worksheets.map((entry) => entry.name), [
    "Buku kas",
    "Rekap per metode",
    "Keterangan",
  ]);
  assert.match(book.getWorksheet("Keterangan")!.getCell("A3").text, /^2 transaksi/);
  const sheet = book.getWorksheet("Buku kas")!;
  assert.equal(sheet.views[0].state, "frozen");
  assert.equal(sheet.views[0].ySplit, 8);
  assert.equal(sheet.autoFilter, "A8:F10");
  assert.equal(sheet.getCell("A1").value, report.name);
  assert.equal(sheet.getCell("D9").value, "Tunai");
  assert.equal(sheet.getCell("D10").value, "TRANSFER");
  assert.equal(sheet.getCell("B9").value, report.rows[0].description);
  assert.equal(sheet.getCell("B9").type, ExcelJS.ValueType.String);
  assert.equal(sheet.getCell("E9").value, 125000);
  assert.equal(sheet.getCell("F10").value, 35000);
  assert.equal(sheet.getCell("E4").value, 125000);
  assert.equal(sheet.getCell("E5").value, 35000);
  assert.equal(sheet.getCell("E6").value, 90000);
  assert.equal(sheet.getCell("E6").numFmt, '"Rp"#,##0;[Red]("Rp"#,##0)');
  assert.equal(sheet.pageSetup.printTitlesRow, "8:8");
});

test("rekap XLSX mencocokkan penerimaan, pengeluaran, dan cakupan hasil ekspor", async () => {
  const items = [
    ...report.rows,
    { ...report.rows[1], method: "CASH" },
    { ...report.rows[0], method: "QRIS", amount: 50000 },
  ];
  for (const rows of [items, items.slice(1, 2), []]) {
    const book = new ExcelJS.Workbook();
    const file = await cashSpreadsheet({ ...report, rows });
    await book.xlsx.load(Buffer.from(file) as unknown as ExcelJS.Buffer);
    const summary = book.getWorksheet("Rekap per metode")!;
    const end = 5 + new Set(rows.map((row) => row.method)).size;
    const total = reportTotals(rows);
    assert.equal(summary.getCell(end, 1).value, "Total");
    assert.equal(summary.getCell(end, 2).value, rows.length);
    assert.equal(summary.getCell(end, 3).value, total.income);
    assert.equal(summary.getCell(end, 4).value, total.expense);
    assert.equal(summary.getCell(end, 5).value, total.income - total.expense);
    if (rows === items) {
      assert.equal(summary.getCell("A5").value, "Tunai");
      assert.equal(summary.getCell("B5").value, 2);
      assert.equal(summary.getCell("E5").value, 90000);
      assert.equal(summary.getCell("E6").value, 50000);
      assert.equal(summary.getCell("E7").value, -35000);
    }
  }
  assert.throws(() => reportTotals([{ ...items[0], kind: "UNKNOWN" }]), /Jenis arus kas/);
});

test("PDF paginates long descriptions and accepts unsupported characters explicitly", async () => {
  const rows = Array.from({ length: 80 }, (_, i) => ({
    ...report.rows[i % 2],
    description: `Baris ${i} - ${"Perlengkapan bengkel ".repeat(15)} 🔧`,
  }));
  const file = await cashPdf({ ...report, rows });
  const pdf = await PDFDocument.load(file);
  assert.ok(pdf.getPageCount() > 2);
  assert.equal(pdf.getTitle(), "Laporan buku kas - Bengkel Uji");
  assert.ok(
    pdf.getPages().every((p) => p.getWidth() === 842 && p.getHeight() === 595),
  );
});

test("report generation rejects oversized or invalid ledger values", async () => {
  assert.throws(() => reportTotals([{ ...report.rows[0], amount: -1 }]));
  await assert.rejects(
    cashSpreadsheet({ ...report, rows: Array(10001).fill(report.rows[0]) }),
  );
  assert.deepEqual(reportTotals(report.rows), {
    income: 125000,
    expense: 35000,
  });
});
