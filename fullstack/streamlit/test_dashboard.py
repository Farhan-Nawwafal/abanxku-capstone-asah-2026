"""Render the Streamlit application with bounded fixtures in the CI runner."""
import unittest
from datetime import date, datetime, timedelta
from hashlib import sha256
import json
from pathlib import Path
from time import time
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

import pandas as pd
import streamlit as st
from streamlit.testing.v1 import AppTest


class Viewer(dict):
    is_logged_in = True
    email = "viewer@example.test"


class DashboardTests(unittest.TestCase):
    def test_worker_with_old_report_modules_recovers_after_deploy(self):
        import report_charts
        import report_navigation

        with patch.object(report_charts, "source_totals"), patch.object(report_navigation, "show_workshop_only"):
            del report_charts.source_totals
            del report_navigation.show_workshop_only
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            self.assertFalse(app.exception)
            self.assertTrue(callable(report_charts.source_totals))
            self.assertTrue(callable(report_navigation.show_workshop_only))
            self.assertEqual("7.770", app.metric[2].value)

    @staticmethod
    def embedded_view(app):
        components = (json.loads(element.proto.json) for element in app.get("bidi_component"))
        return parse_qs(next(data["view"] for data in components if "view" in data))

    def test_monthly_table_includes_inactive_months_and_expense_only_periods(self):
        from report_charts import monthly_totals

        period = (date(2026, 1, 30), date(2026, 5, 2))
        hourly = pd.DataFrame([
            [date(2026, 2, 1), 8000, 2], [date(2026, 2, 1), 2500, 1],
        ], columns=["day", "revenue", "receipts"])
        expenses = pd.DataFrame([[date(2026, 4, 30), 3500]], columns=["day", "expense"])
        trend = monthly_totals(hourly, expenses, period)
        self.assertEqual([f"2026-0{i}" for i in range(1, 6)], trend.index.tolist())
        self.assertEqual([0, 10500, 0, 0, 0], trend.revenue.tolist())
        self.assertEqual([0, 3, 0, 0, 0], trend.receipts.tolist())
        self.assertEqual([0, 0, 0, 3500, 0], trend.expense.tolist())
        self.assertEqual(3500, monthly_totals(hourly.iloc[:0], expenses, period).expense.sum())
        self.assertTrue(monthly_totals(hourly.iloc[:0], expenses.iloc[:0], period).empty)

    def test_combined_breakdown_separates_sources_and_reconciles_with_workshop(self):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = True
        day = date(2026, 1, 1)

        def query(sql, *args, **kwargs):
            if "paid_item_lines" in str(sql):
                return pd.DataFrame([
                    ["live:a", day, 8, "lunas", "part", "Ban baru", "Ban", 1, 12000, 8000],
                    ["live:a", day, 8, "lunas", "oil", "Oli baru", "Oli", 2, 15000, 9000],
                ], columns="sale_id date hour status item_id item category quantity revenue cogs".split())
            if "expense_daily" in str(sql):
                return pd.DataFrame(columns=["date", "expense"])
            return pd.DataFrame(columns=["category", "stock", "minimum", "sku"])

        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=query):
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params.update({"laporan": "Arsip dan penjualan baru", "kategori": "Oli",
                                     "combined_period": ["2024-01-01", day.isoformat()]})
            app.run(timeout=120)
            self.assertFalse(list(app.exception))
            totals = app.dataframe[0].value
            self.assertEqual({"Arsip sintetis", "Bengkel"}, set(totals.Sumber))
            self.assertEqual([["Bengkel", "Lunas", 1, 2, "Rp15.000"]],
                             totals.loc[totals.Sumber.eq("Bengkel")].values.tolist())
            self.assertEqual(int(app.metric[2].value.replace(".", "")), totals.Nota.sum())
            app.button(key="workshop_only").click().run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual((day, day), app.date_input[0].value)
            self.assertEqual("Lunas", app.selectbox(key="status").value)
            self.assertEqual("Semua kategori", app.selectbox(key="kategori").value)
            self.assertEqual([["Bengkel", "Lunas", 1, 3, "Rp27.000"]], app.dataframe[0].value.values.tolist())
            self.assertEqual([["2026-01", 1, "Rp27.000", "Rp0"]], app.dataframe[1].value.values.tolist())
            self.assertEqual("Rp27.000", app.metric[0].value)
            db.scalar.return_value = False
            app.button(key="refresh_sales").click().run(timeout=120)
            self.assertFalse(list(app.dataframe))

    def test_archive_guide_and_filter_reset_restore_parent_and_keep_theme(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="dark"))
        with patch.object(st, "context", context), patch.object(st, "user", {}), patch.object(st, "connection") as db:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params.update({"laporan": "Arsip penjualan", "tema": "dark", "status": "Menunggu",
                                     "kategori": "Oli", "archive_period": ["2024-01-01", "2024-01-31"]})
            app.run(timeout=120)
            self.assertIn("Cara menggunakan dasbor", app.expander[0].label)
            self.assertIn("21 nota", " ".join(e.value for e in app.markdown))
            self.assertEqual("21", app.metric[2].value)
            app.selectbox(key="barang").set_value("texal matic").run(timeout=120)
            self.assertEqual("2", app.metric[2].value)
            app.button(key="reset_sales").click().run(timeout=120)
            for _ in range(2):
                self.assertFalse(list(app.exception))
                self.assertEqual("7.770", app.metric[2].value)
                self.assertEqual({
                    "laporan": ["Arsip penjualan"], "tema": ["dark"],
                    "archive_period": ["2024-01-01", "2025-12-31"], "kategori": ["Semua kategori"],
                    "status": ["Semua status"], "barang": ["Semua barang dan jasa"],
                }, self.embedded_view(app))
                app.run(timeout=120)
            db.assert_not_called()

    def test_archive_shortcuts_and_empty_item_recovery_keep_selected_dates(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="light"))
        with patch.object(st, "context", context), patch.object(st, "user", {}), patch.object(st, "connection") as db:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            app.button(key="example_oil").click().run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual("21", app.metric[2].value)
            self.assertIn("21 dari 341 nota", " ".join(item.value for item in app.caption))
            self.assertEqual(["Oli"], self.embedded_view(app)["kategori"])
            app.button(key="period_archive_period_2025-01-01").click().run(timeout=120)
            self.assertEqual(["2025-01-01", "2025-12-31"], self.embedded_view(app)["archive_period"])
            self.assertEqual(["Menunggu"], self.embedded_view(app)["status"])
            app.date_input[0].set_value((date(2024, 1, 1),) * 2)
            app.selectbox(key="barang").set_value("texal matic").run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual("0", app.metric[2].value)
            app.button(key="clear_sales_filters").click().run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual(["2024-01-01"] * 2, self.embedded_view(app)["archive_period"])
            self.assertEqual(["Semua status"], self.embedded_view(app)["status"])
            self.assertGreater(int(app.metric[2].value), 0)
            app.button(key="reset_sales").click().run(timeout=120)
            self.assertEqual("7.770", app.metric[2].value)
            db.assert_not_called()

    def test_stale_sales_filters_never_expand_to_all_receipts(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="light"))
        with patch.object(st, "context", context), patch.object(st, "user", {}), patch.object(st, "connection") as db:
            for name in ("status", "kategori", "barang"):
                with self.subTest(name=name):
                    app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
                    app.query_params.update({"laporan": "Arsip penjualan", name: "Pilihan lama"})
                    for _ in range(2):
                        app.run(timeout=120)
                        self.assertFalse(list(app.exception))
                        self.assertFalse(list(app.metric))
                        self.assertIn("tidak tersedia", app.warning[0].value)
                        self.assertNotIn("archive_period", self.embedded_view(app))
            app.button(key="reset_sales").click().run(timeout=120)
            self.assertEqual("7.770", app.metric[2].value)
            db.assert_not_called()

    def test_combined_refresh_and_status_recovery_preserve_filters_and_recheck_owner(self):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = True
        day = date(2026, 1, 1)
        rows = [["live:a", day, 8, "lunas", "part", "Ban baru", "Ban", 1, 12000, 8000]]

        def query(sql, *args, **kwargs):
            if "paid_item_lines" in str(sql):
                return pd.DataFrame(rows, columns="sale_id date hour status item_id item category quantity revenue cogs".split())
            if "expense_daily" in str(sql):
                return pd.DataFrame(columns=["date", "expense"])
            return pd.DataFrame(columns=["category", "stock", "minimum", "sku"])

        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=query):
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params.update({"laporan": "Arsip dan penjualan baru", "combined_period": [day.isoformat()] * 2,
                                     "status": "Menunggu", "kategori": "Ban", "barang": "Ban baru"})
            app.run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual("0", app.metric[2].value)
            self.assertEqual("Lunas · 1 nota", app.button(key="matching_lunas").label)
            app.button(key="matching_lunas").click().run(timeout=120)
            self.assertEqual("Rp12.000", app.metric[0].value)
            rows.append(["live:b", day, 9, "lunas", "part", "Ban baru", "Ban", 2, 24000, 16000])
            app.button(key="refresh_sales").click().run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual("Rp36.000", app.metric[0].value)
            self.assertEqual((day, day), app.date_input[0].value)
            self.assertEqual("Lunas", app.selectbox(key="status").value)
            self.assertEqual("Ban baru", app.selectbox(key="barang").value)
            self.assertEqual("Ban", app.selectbox(key="kategori").value)
            db.scalar.return_value = False
            app.button(key="refresh_sales").click().run(timeout=120)
            self.assertFalse(list(app.metric))
            self.assertFalse(list(app.dataframe))
            self.assertEqual(4, db.scalar.call_count)

    def test_archive_comparison_uses_only_matching_lines_and_finds_nearest_day(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="light"))
        with patch.object(st, "context", context), patch.object(st, "user", {}), patch.object(st, "connection") as db:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params.update({"laporan": "Arsip penjualan", "status": "Menunggu", "kategori": "Oli",
                                     "barang": "texal matic", "archive_period": ["2024-01-01"] * 2})
            app.run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertIn("tidak tersedia secara lengkap", app.code[0].value)
            self.assertNotIn("Selisih terhadap", app.code[0].value)
            self.assertIn("05/01/2024", app.button(key="matching_day").label)
            app.button(key="matching_day").click().run(timeout=120)
            self.assertEqual(["2024-01-05"] * 2, self.embedded_view(app)["archive_period"])
            self.assertEqual("1", app.metric[2].value)
            app.date_input[0].set_value((date(2024, 1, 5), date(2024, 1, 6))).run(timeout=120)
            summary = app.code[0].value
            self.assertIn("Menunggu · Oli · texal matic", summary)
            self.assertIn("2 nota · 4 unit", summary)
            self.assertIn("03/01/2024 sampai 04/01/2024 WIB", summary)
            self.assertIn("Penjualan naik Rp256.000", summary)
            self.assertIn("Laba kotor naik Rp56.000", summary)
            self.assertNotIn("http", summary)
            self.assertNotIn("%", summary)
            self.assertEqual("Rp256.000", app.metric[0].value)
            app.date_input[0].set_value((date(2024, 1, 7),) * 2).run(timeout=120)
            self.assertIn("06/01/2024", app.button(key="matching_day").label)
            self.assertIn("Penjualan turun Rp128.000", app.code[0].value)
            db.assert_not_called()

    def test_recent_shortcuts_include_today_and_restore_live_month(self):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = True
        today = datetime.now(ZoneInfo("Asia/Jakarta")).date()
        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", return_value=pd.DataFrame(columns=[
                 "day", "hour", "revenue", "receipts", "units", "cogs", "item_id", "name", "category",
                 "last_day", "first_id", "second_id", "status", "products", "expense",
             ])) as read:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            for days in (7, 30):
                first = today - timedelta(days=days - 1)
                app.button(key=f"period_sales_period_{first}").click().run(timeout=120)
                self.assertFalse(list(app.exception))
                self.assertEqual((first, today), app.date_input[0].value)
                self.assertEqual({"start": first, "end": today}, read.call_args.kwargs["params"])
                self.assertIn("Belum ada nota lunas", app.info[0].value)
            app.button(key="reset_sales").click().run(timeout=120)
            self.assertEqual((today.replace(day=1), today), app.date_input[0].value)

    def test_inventory_search_status_reset_and_lost_access(self):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = True
        stock = pd.DataFrame([
            ["A1", "Oli", "Pelumas", "Rak [1]", 0, "pcs", 0, "Perlu restok", 3000, 5000, 0],
            ["A2", "Ban", "Roda", "Rak [1]", 2, "pcs", 2, "Perlu restok", 3000, 5000, 6000],
            ["A3", "Busi", "Mesin", "Rak 2", 4, "pcs", 2, "Aman", 3000, 5000, 12000],
        ], columns="sku name category location stock unit minimum status buy_price sell_price stock_value".split())
        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=lambda *_: stock.copy()):
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params["laporan"] = "Persediaan saat ini"
            app.run(timeout=120)
            self.assertEqual("Rp18.000", app.metric[1].value)
            self.assertIn("Kondisi stok", " ".join(e.value for e in app.markdown))
            app.text_input(key="stock_query").set_value("rAK [1]").run(timeout=120)
            self.assertEqual(["A1", "A2"], app.dataframe[0].value["SKU"].tolist())
            self.assertNotIn("stock_query", app.query_params)
            for condition, value, sku in [("Menipis", "Rp6.000", "A2"), ("Habis", "Rp0", "A1")]:
                app.selectbox(key="stock_condition").set_value(condition).run(timeout=120)
                self.assertFalse(list(app.exception))
                self.assertEqual(value, app.metric[1].value)
                self.assertEqual([sku], app.dataframe[0].value["SKU"].tolist())
                self.assertEqual([condition], app.dataframe[0].value["Status"].tolist())
            app.selectbox(key="stock_condition").set_value("Aman").run(timeout=120)
            self.assertFalse(list(app.dataframe))
            self.assertIn("Tidak ada barang", app.info[0].value)
            app.button(key="clear_stock_condition").click().run(timeout=120)
            self.assertEqual("rAK [1]", app.text_input(key="stock_query").value)
            self.assertEqual(["A1", "A2"], app.dataframe[0].value["SKU"].tolist())
            app.button(key="reset_inventory").click().run(timeout=120)
            self.assertEqual("Rp18.000", app.metric[1].value)
            self.assertEqual(3, len(app.dataframe[0].value))
            db.scalar.return_value = False
            app.run(timeout=120)
            self.assertFalse(list(app.dataframe))
            self.assertFalse(list(app.metric))
            self.assertFalse(list(app.text_input))

    def test_inventory_exact_category_scopes_totals_and_shopping_list_across_refreshes(self):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = True
        stock = pd.DataFrame([
            ["A", "Oli motor", "Oli", "Rak 1", 1, "liter", 1, "Perlu restok", 3000, 5000, 3000],
            ["B", "Oli gardan", "Oli gardan", "Rak 1", 2, "liter", 3, "Perlu restok", 5000, 7000, 10000],
            ["C", "Oli motor 2", "Oli", "Rak 2", 3, "liter", 2, "Aman", 3000, 5000, 9000],
        ], columns="sku name category location stock unit minimum status buy_price sell_price stock_value".split())
        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=lambda *_: stock.copy()):
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params["laporan"] = "Persediaan saat ini"
            app.run(timeout=120)
            app.selectbox(key="stock_category").set_value("Oli").run(timeout=120)
            self.assertEqual(["A", "C"], app.dataframe[-1].value["SKU"].tolist())
            self.assertEqual("Rp12.000", app.metric[1].value)
            self.assertNotIn("stock_category", app.query_params)
            app.toggle(key="stock_by_rack").set_value(True)
            app.selectbox(key="stock_location").set_value("Rak 1")
            app.button(key="stock_attention").click().run(timeout=120)
            self.assertEqual(["A"], app.dataframe[-1].value["SKU"].tolist())
            self.assertEqual("Rp3.000", app.metric[1].value)
            self.assertNotIn("Oli gardan", app.code[0].value)
            stock.loc[stock.category.eq("Oli"), "category"] = "Pelumas"
            app.run(timeout=120)
            self.assertEqual("Oli", app.selectbox(key="stock_category").value)
            self.assertFalse(list(app.dataframe))
            self.assertFalse(list(app.code))
            app.button(key="reset_inventory").click().run(timeout=120)
            self.assertIsNone(app.selectbox(key="stock_category").value)
            self.assertEqual("Rp22.000", app.metric[1].value)
            self.assertFalse(list(app.exception))

    def test_inventory_rack_review_scopes_by_exact_location_and_keeps_filters_on_move(self):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = True
        stock = pd.DataFrame([
            ["A", "Busi", "Mesin", "Rak 10", 0, "pcs", 0, "Perlu restok", 3000, 5000, 0],
            ["B", "Oli", "Pelumas", "Rak 1", 2, "liter", 3, "Perlu restok", 3000, 5000, 6000],
            ["C", "Busi 2", "Mesin", "Rak 1", 5, "pcs", 2, "Aman", 3000, 5000, 15000],
            ["D", "Busi 3", "Mesin", "Rak 1", 1, "pcs", 1, "Perlu restok", 3000, 5000, 3000],
        ], columns="sku name category location stock unit minimum status buy_price sell_price stock_value".split())
        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=lambda *_: stock.copy()) as reads:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params["laporan"] = "Persediaan saat ini"
            app.run(timeout=120)
            app.toggle(key="stock_by_rack").set_value(True).run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual(2, reads.call_count)
            counts = app.dataframe[0].value
            self.assertEqual(["Rak 10", "Rak 1"], counts["Lokasi"].tolist())
            self.assertEqual([["Rak 10", 1, 0, 0, 1], ["Rak 1", 0, 2, 1, 3]], counts.values.tolist())
            needs = app.dataframe[1].value.set_index("SKU")
            self.assertEqual({"A": 1, "B": 2, "D": 1}, needs["Tambah"].to_dict())
            self.assertEqual({"A": "Rp3.000", "B": "Rp6.000", "D": "Rp3.000"}, needs["Estimasi biaya"].to_dict())
            self.assertIn("Estimasi belanja **Rp12.000**", " ".join(e.value for e in app.markdown))
            self.assertEqual("liter", needs.at["B", "Satuan"])
            self.assertEqual("Salin daftar belanja per rak", app.expander[-1].label)
            busi = "• D · Busi 3 · Rak 1 | Sisa 1 · Minimum 1 | Tambah 1 pcs"
            self.assertEqual(
                f"Rak 1\n{busi}\n• B · Oli · Rak 1 | Sisa 2 · Minimum 3 | Tambah 2 liter\n\n"
                "Rak 10\n• A · Busi · Rak 10 | Sisa 0 · Minimum 0 | Tambah 1 pcs",
                app.code[0].value,
            )
            app.selectbox(key="stock_condition").set_value("Aman").run(timeout=120)
            self.assertFalse(list(app.code))
            app.selectbox(key="stock_location").set_value("Rak 1").run(timeout=120)
            app.button(key="stock_attention").click().run(timeout=120)
            self.assertEqual(["B", "D"], app.dataframe[-1].value["SKU"].tolist())
            self.assertEqual("Rp9.000", app.metric[1].value)
            app.text_input(key="stock_query").set_value("MESIN  busi").run(timeout=120)
            self.assertEqual(["D"], app.dataframe[-1].value["SKU"].tolist())
            self.assertIn("Estimasi belanja **Rp3.000**", " ".join(e.value for e in app.markdown))
            self.assertEqual(f"Rak 1\n{busi}", app.code[0].value)
            self.assertNotIn("stock_location", app.query_params)
            stock["location"] = "Rak 10"
            app.run(timeout=120)
            self.assertFalse(list(app.dataframe))
            self.assertFalse(list(app.code))
            self.assertEqual("Rak 1", app.selectbox(key="stock_location").value)
            app.button(key="reset_inventory").click().run(timeout=120)
            self.assertEqual(4, len(app.dataframe[-1].value))
            db.scalar.return_value = False
            app.run(timeout=120)
            self.assertFalse(list(app.dataframe))
            self.assertFalse(list(app.metric))
            self.assertFalse(list(app.toggle))
            self.assertFalse(list(app.code))

    def test_archive_links_preserve_one_day_and_clip_only_overlapping_periods(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="light"))
        cases = [
            (["2025-12-31", "2025-12-31"], ["2025-12-31", "2025-12-31"], "15", "Rp9.795.000"),
            (["2023-12-31", "2024-01-31"], ["2024-01-01", "2024-01-31"], "341", "Rp211.462.007"),
            (["2025-12-20", "2026-01-31"], ["2025-12-20", "2025-12-31"], "112", "Rp67.718.503"),
        ]
        with patch.object(st, "context", context), patch.object(st, "user", {}), patch.object(st, "connection") as db:
            for linked, displayed, count, amount in cases:
                with self.subTest(linked=linked):
                    app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
                    app.query_params.update({"laporan": "Arsip penjualan", "archive_period": linked})
                    app.run(timeout=120)
                    self.assertFalse(list(app.exception))
                    self.assertEqual(displayed, [day.isoformat() for day in app.date_input[0].value])
                    self.assertEqual(linked != displayed, bool(len(app.warning)))
                    metrics = {metric.label: metric.value for metric in app.metric}
                    self.assertEqual((count, amount), (metrics["Jumlah nota"], metrics["Pendapatan"]))
                    self.assertEqual(displayed, self.embedded_view(app)["archive_period"])
            db.assert_not_called()

    def test_invalid_archive_links_never_show_the_entire_archive(self):
        for linked in (["2026-01-01", "2026-04-01"], ["2023-10-01", "2023-12-31"],
                       ["2025-01-01", "2024-12-31"], ["2024-02-30", "2024-03-01"], [""], ["", "2025-12-31"]):
            with self.subTest(linked=linked), patch.object(st, "user", {}):
                app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
                app.query_params.update({"laporan": "Arsip penjualan", "archive_period": linked})
                for _ in range(2):
                    app.run(timeout=120)
                    self.assertFalse(list(app.exception))
                    self.assertFalse(list(app.metric))
                    self.assertEqual(1, len(app.warning))
                    self.assertEqual((), app.date_input[0].value)

    def test_archive_calendar_keeps_filters_and_reports_explicit_defaults_to_parent(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="light"))
        with patch.object(st, "context", context), patch.object(st, "user", {}):
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            self.assertEqual({
                "laporan": ["Arsip penjualan"], "archive_period": ["2024-01-01", "2025-12-31"],
                "kategori": ["Semua kategori"], "status": ["Semua status"], "barang": ["Semua barang dan jasa"],
            }, self.embedded_view(app))
            app.selectbox(key="status").set_value("Menunggu")
            app.selectbox(key="kategori").set_value("Oli")
            app.date_input[0].set_value((date(2024, 1, 1),)).run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertFalse(list(app.metric))
            self.assertIn("tanggal awal dan akhir", app.info[0].value)
            app.date_input[0].set_value((date(2024, 1, 1), date(2024, 1, 31))).run(timeout=120)
            self.assertFalse(list(app.exception))
            view = self.embedded_view(app)
            self.assertEqual(["2024-01-01", "2024-01-31"], view["archive_period"])
            self.assertEqual(["Oli"], view["kategori"])
            self.assertEqual(["Menunggu"], view["status"])
            self.assertEqual("21", next(metric.value for metric in app.metric if metric.label == "Jumlah nota"))
            app.selectbox(key="status").set_value("Semua status")
            app.selectbox(key="kategori").set_value("Semua kategori")
            app.date_input[0].set_value((date(2025, 12, 31),) * 2).run(timeout=120)
            view = self.embedded_view(app)
            self.assertEqual(["2025-12-31", "2025-12-31"], view["archive_period"])
            self.assertEqual(["Semua kategori"], view["kategori"])
            self.assertEqual(["Semua status"], view["status"])

    def test_public_url_excludes_cloud_frame_path_and_embed_flags(self):
        from report_navigation import public_app_url

        cloud = "https://dashboard-yonk-jaya-terus.streamlit.app"
        for internal, public in [
            (cloud + "/~/+", cloud + "/"),
            (cloud + "/~/+/", cloud + "/"),
            ("https://example.org/dasbor/", "https://example.org/dasbor/"),
        ]:
            with self.subTest(url=internal), patch.object(
                st, "context", SimpleNamespace(url=internal + "?embed=true&embed_options=show_toolbar")
            ):
                self.assertEqual(public, public_app_url())

    def test_embed_waits_for_owner_without_sql_or_google(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="light"))
        with patch.object(st, "context", context), patch.object(st, "connection") as connect, \
             patch.object(st, "login") as login, patch("report_access._verify") as verify:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params.update({"embed": "true", "laporan": "Persediaan saat ini"})
            app.run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertIn("Memeriksa akses", app.caption[0].value)
            self.assertEqual(["Persediaan saat ini"], self.embedded_view(app)["laporan"])
            self.assertFalse(list(app.get("link_button")))
            self.assertFalse(list(app.metric))
            nonce = app.session_state["_report_nonce"]
            self.assertEqual(64, len(nonce))
            components = [element.proto.json for element in app.get("bidi_component")]
            self.assertNotIn(nonce, "".join(components))
            challenges = [json.loads(data)["challenge"] for data in components if '"challenge"' in data]
            self.assertEqual([sha256(nonce.encode()).hexdigest()], challenges)
            connect.assert_not_called()
            login.assert_not_called()
            verify.assert_not_called()

    @patch("report_access.request_ticket", return_value={"timeout": True})
    def test_embedded_live_reports_without_proof_offer_standalone_before_sql(self, _ticket):
        public = "https://dashboard-yonk-jaya-terus.streamlit.app"
        context = SimpleNamespace(is_embedded=True, url=public + "/~/+", theme=SimpleNamespace(type="light"))
        reports = ("Kinerja penjualan", "Persediaan saat ini", "Arsip dan penjualan baru")
        for user in (SimpleNamespace(is_logged_in=False), Viewer(email=Viewer.email, email_verified=True)):
            with patch.object(st, "context", context), patch.object(st, "user", user), \
                 patch.object(st, "connection") as connect, patch.object(st, "login") as login:
                app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
                app.query_params.update({"embed": "true", "embed_options": "show_toolbar"})
                app.run(timeout=120)
                self.assertEqual("Arsip penjualan", app.radio[0].value)
                self.assertEqual(6, len(app.metric))
                for report in reports:
                    app.query_params["sales_period"] = ["2026-12-01", "2026-12-10"]
                    app.radio[0].set_value(report).run(timeout=120)
                    self.assertFalse(list(app.exception))
                    self.assertFalse(list(app.button))
                    self.assertFalse(list(app.metric))
                    link = app.get("link_button")[0].proto.url
                    self.assertEqual(public + "/", link.split("?")[0])
                    expected = {"laporan": [report]}
                    if report == "Kinerja penjualan":
                        expected["sales_period"] = ["2026-12-01", "2026-12-10"]
                    self.assertEqual(expected, parse_qs(urlsplit(link).query))
                    self.assertEqual(expected, self.embedded_view(app))
                connect.assert_not_called()
                login.assert_not_called()

    def test_embedded_owner_checks_server_identity_and_database_permissions(self):
        context = SimpleNamespace(is_embedded=True, url="https://example.org/", theme=SimpleNamespace(type="light"))
        ticket = {"proof": "a" * 64, "expiresAt": int(time() * 1000) + 240000}
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        stock = pd.DataFrame(columns=["sku", "stock_value"])
        with patch.object(st, "context", context), patch.object(st, "user", SimpleNamespace(is_logged_in=False)), \
             patch.object(st, "connection", return_value=connection), patch.object(st, "login") as login, \
             patch("report_access.request_ticket", return_value=ticket), \
             patch("report_access._verify", return_value=Viewer.email) as verify, \
             patch.object(pd, "read_sql_query", return_value=stock) as reads:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params.update({"embed": "true", "laporan": "Persediaan saat ini"})
            app.session_state["_report_nonce"] = "b" * 64
            db.scalar.return_value = True
            app.run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual("Jenis barang aktif", app.metric[0].label)
            self.assertEqual({"email": Viewer.email}, db.scalar.call_args.args[1])
            verify.assert_called_once_with("b" * 64, ticket["proof"], ticket["expiresAt"])
            db.scalar.return_value = False
            app.run(timeout=120)
            self.assertFalse(list(app.metric))
            self.assertIn("pemilik bengkel", app.error[0].value)
            self.assertEqual(2, db.scalar.call_count)
            reads.assert_called_once()
            verify.assert_called_once()
            login.assert_not_called()

    def test_access_bound_to_nonce_expiry_and_periodic_revalidation(self):
        from report_access import verified_email

        ticket = {"proof": "a" * 64, "expiresAt": 400000}
        state = {"_report_nonce": "b" * 64}
        with patch.object(st, "session_state", state), patch("report_access._verify") as verify, \
             patch("report_access.monotonic", return_value=0) as clock, patch("report_access.time", return_value=100):
            for invalid in (None, {}, False, {**ticket, "proof": "bad"}, {**ticket, "expiresAt": 100000}):
                self.assertIsNone(verified_email(invalid))
            verify.assert_not_called()
            verify.side_effect = [Viewer.email, None, Viewer.email, None]
            self.assertEqual(Viewer.email, verified_email(ticket))
            clock.return_value = 44
            self.assertEqual(Viewer.email, verified_email(ticket))
            verify.assert_called_once()
            clock.return_value = 45
            self.assertIsNone(verified_email(ticket))
            renewed = {**ticket, "proof": "d" * 64}
            self.assertEqual(Viewer.email, verified_email(renewed))
            state["_report_nonce"] = "e" * 64
            self.assertIsNone(verified_email(renewed))

    def test_verifier_only_accepts_direct_valid_response(self):
        import report_access

        with patch.object(report_access, "WEB_ORIGIN", "https://web.example.org"), \
             patch.object(report_access, "HTTPSConnection") as connection:
            client = connection.return_value
            response = client.getresponse.return_value
            for code, data, expected in [
                (302, {"email": Viewer.email}, None), (403, {"email": Viewer.email}, None),
                (200, None, None), (200, {"email": " "}, None), (200, {"email": Viewer.email}, Viewer.email),
            ]:
                response.status = code
                response.read.return_value = json.dumps(data).encode()
                self.assertEqual(expected, report_access._verify("b" * 64, "a" * 64, 200000))
            method, path, payload, headers = client.request.call_args.args
            self.assertEqual(("POST", "/api/streamlit/verify"), (method, path))
            self.assertEqual({"Content-Type": "application/json"}, headers)
            self.assertEqual({"proof": "a" * 64, "nonce": "b" * 64, "expiresAt": 200000}, json.loads(payload))
            self.assertEqual("web.example.org", connection.call_args.args[0])
            client.getresponse.side_effect = TimeoutError
            self.assertIsNone(report_access._verify("b" * 64, "a" * 64, 200000))
            self.assertEqual(6, client.request.call_count)
            self.assertEqual(6, client.close.call_count)

    def test_standalone_report_link_runs_google_login_only_after_click(self):
        with patch.object(st, "user", SimpleNamespace(is_logged_in=False)), \
             patch.object(st, "connection") as connect, patch.object(st, "login") as login:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params["laporan"] = "Persediaan saat ini"
            app.run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual("Persediaan saat ini", app.radio[0].value)
            self.assertEqual("Masuk dengan Google", app.button[0].label)
            login.assert_not_called()
            app.button[0].click().run(timeout=120)
            login.assert_called_once_with()
            connect.assert_not_called()

    def test_identity_required_before_connecting_to_database(self):
        guests = [
            ({}, "Konfigurasi masuk Google belum tersedia."),
            (Viewer(email=Viewer.email, email_verified=False), "Alamat email akun harus terverifikasi."),
        ]
        for guest, message in guests:
            with self.subTest(message=message), patch.object(st, "user", guest), patch.object(st, "connection") as connect:
                app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
                for report in ("Kinerja penjualan", "Persediaan saat ini", "Arsip dan penjualan baru"):
                    app.radio[0].set_value(report).run(timeout=120)
                    self.assertFalse(list(app.exception))
                    self.assertTrue(app.error[0].value.startswith(message))
                    self.assertFalse(list(app.metric))
                connect.assert_not_called()

    def test_guest_archive_reconciles_with_reference_and_filters(self):
        # Reference totals from the reconciled synthetic archive, independent of the renderer.
        def metrics(app):
            self.assertFalse(list(app.exception))
            self.assertFalse(list(app.error))
            return {metric.label: metric.value for metric in app.metric}

        def select(app, label, value):
            selector = next(widget for widget in app.selectbox if widget.label == label)
            selector.set_value(value)

        with patch.object(st, "user", {}), patch.object(st, "connection") as connect:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            self.assertEqual("Arsip penjualan", app.radio[0].value)
            self.assertEqual({
                "Pendapatan": "Rp4.637.507.712", "Jumlah nota": "7.770", "Unit terjual": "57.174",
                "Laba kotor": "Rp1.227.867.712", "Margin kotor": "26,48%", "Rata-rata per nota": "Rp596.848",
            }, metrics(app))
            select(app, "Status nota", "Menunggu")
            app.run(timeout=120)
            self.assertEqual("836", metrics(app)["Jumlah nota"])
            self.assertEqual("Rp507.930.532", metrics(app)["Pendapatan"])

            app.date_input[0].set_value((date(2024, 1, 1), date(2024, 1, 31)))
            select(app, "Kategori", "Oli")
            app.run(timeout=120)
            january = metrics(app)
            self.assertEqual(("21", "69", "Rp3.978.000", "Rp903.000"),
                             tuple(january[key] for key in ("Jumlah nota", "Unit terjual", "Pendapatan", "Laba kotor")))

            select(app, "Barang atau jasa", "texal matic")
            app.run(timeout=120)
            item = metrics(app)
            self.assertEqual(("2", "4", "Rp256.000"),
                             tuple(item[key] for key in ("Jumlah nota", "Unit terjual", "Pendapatan")))
            connect.assert_not_called()

    def render(self, allowed, populated=False, multiple=False):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = allowed
        tables = {
            "sales_hourly": (["day", "hour", "revenue", "receipts", "units", "cogs"], ["2026-12-01", 10, 25000, 1, 2, 5000]),
            "item_daily": (["item_id", "name", "category", "units", "revenue", "last_day"],
                           ["oli", "Oli", "Pelumas", 2, 25000, "2026-12-01"]),
            "basket_pair_ids": (["first_id", "second_id", "receipts"], None),
            "stock_status": (["status", "products"], ["Aman", 1]),
            "expense_daily": (["day", "expense"], ["2026-12-01", 10000]),
        }

        def query(sql, *args, **kwargs):
            key = next(key for key in tables if key in str(sql))
            columns, row = tables[key]
            rows = [row] if populated and row is not None else []
            if multiple and key == "item_daily":
                rows += [
                    ["b", "Filter", "Mesin", 3, 3000, "2026-12-01"],
                    ["b", "Filter lama", "Mesin", 2, 1000, "2026-11-30"],
                    ["c", "Filter", "Mesin", 4, 4000, "2026-12-01"],
                    ["d", "Ring", "Mesin", 1, 1000, "2026-12-01"],
                ]
            if multiple and key == "basket_pair_ids":
                rows = [["b", "c", 2]]
                if "ANY" in str(sql):
                    self.assertEqual(["b", "c", "oli", "d"], kwargs["params"]["ids"])
                    rows += [["b", "oli", 1]]
            return pd.DataFrame(rows, columns=columns)

        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=query) as reads:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            self.assertEqual([], list(app.exception))
            self.assertEqual((6 if multiple else 5) if allowed else 0, reads.call_count,
                             [msg.value for msg in (*app.error, *app.info, *app.warning)])
            return app

    def test_inactive_or_unauthorized_viewer(self):
        self.assertEqual(1, len(self.render(False).error))

    def test_empty_and_populated_workshop(self):
        for populated in [False, True]:
            with self.subTest(populated=populated):
                app = self.render(True, populated)
                self.assertEqual(6, len(app.metric))
                self.assertEqual(8, len(app.subheader))
                self.assertEqual("Rp25.000" if populated else "Rp0", app.metric[0].value)
                self.assertEqual("80,00%" if populated else "0,00%", app.metric[4].value)
                if populated:
                    self.assertEqual("", app.table[0].value.at["Oli", "Oli"])

    def test_symmetric_matrix_uses_stable_ids_and_keeps_sparse_pairs(self):
        matrix = self.render(True, populated=True, multiple=True).table[0].value
        self.assertEqual(["Filter (b)", "Filter (c)", "Oli", "Ring"], list(matrix.columns))
        pd.testing.assert_frame_equal(matrix, matrix.T)
        self.assertEqual("2", matrix.at["Filter (b)", "Filter (c)"])
        self.assertEqual("1", matrix.at["Oli", "Filter (b)"])
        self.assertEqual("0", matrix.at["Ring", "Oli"])
        self.assertTrue(all(matrix.at[label, label] == "" for label in matrix.index))
