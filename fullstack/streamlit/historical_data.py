"""Read the same curated, synthetic workshop archive as the Next.js analysis."""

import json
from pathlib import Path

import pandas as pd


def load_history():
    app_dir = Path(__file__).resolve().parent
    relative_file = Path("data") / "historical-analytics.json"
    archive_path = app_dir / relative_file  # Standalone dashboard ZIP.
    if not archive_path.is_file():
        archive_path = app_dir.parent / relative_file  # Fullstack repository.
    with archive_path.open(encoding="utf-8") as source:
        archive = json.load(source)

    meta = archive["meta"]
    if meta["schemaVersion"] != 1 or meta["dataType"] != "synthetic" or meta["timezone"] != "Asia/Jakarta":
        raise ValueError("Format atau zona waktu arsip bengkel belum didukung.")

    receipts = pd.DataFrame(archive["transactions"], columns=meta["transactionColumns"])
    receipts["date"] = pd.to_datetime(receipts["date"], format="%Y-%m-%d")
    items = pd.DataFrame(archive["items"]).rename(columns={"id": "item_id", "name": "item"})
    sales = pd.DataFrame(archive["lines"], columns=meta["lineColumns"]).rename(
        columns={"transactionIndex": "sale_id", "subtotal": "revenue"}
    )
    sales = sales.join(receipts[["date", "hour", "status"]], on="sale_id", validate="many_to_one")
    sales = sales.join(items[["item_id", "item", "category"]], on="itemIndex", validate="many_to_one")
    if sales[["date", "item_id"]].isna().any().any():
        raise ValueError("Arsip memuat rincian dengan referensi nota atau barang yang tidak ditemukan.")
    sales = sales[["sale_id", "date", "hour", "status", "item_id", "item", "category", "quantity", "revenue", "cogs"]]

    expenses = pd.DataFrame(archive["expenseDays"], columns=meta["expenseColumns"])
    expenses["date"] = pd.to_datetime(expenses["date"], format="%Y-%m-%d")
    expenses["expense"] = expenses["operating"] + expenses["payroll"] + expenses["stockPurchases"]
    stock = pd.DataFrame(archive["historicalStock"]).rename(
        columns={"id": "item_id", "name": "item", "balance": "stock"}
    )
    return sales, expenses[["date", "expense"]], stock[["item_id", "item", "category", "opening", "stock", "minimum"]]
