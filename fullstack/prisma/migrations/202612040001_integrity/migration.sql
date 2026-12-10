BEGIN;

CREATE TYPE "StockMovementKind" AS ENUM ('INITIAL', 'IN', 'OUT', 'MOVE');
CREATE TYPE "SaleLineKind" AS ENUM ('product', 'service');
ALTER TABLE "StockMovement" ALTER COLUMN "kind" TYPE "StockMovementKind" USING "kind"::"StockMovementKind";
ALTER TABLE "SaleLine" DROP CONSTRAINT "SaleLine_kind";
ALTER TABLE "SaleLine" ALTER COLUMN "kind" TYPE "SaleLineKind" USING "kind"::"SaleLineKind";

ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_direction" CHECK (
  ("kind" = 'INITIAL' AND "quantity" >= 0) OR
  ("kind" = 'IN' AND "quantity" > 0) OR
  ("kind" = 'OUT' AND "quantity" < 0) OR
  ("kind" = 'MOVE' AND "quantity" = 0)
);
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_kind" CHECK (
  ("kind" = 'product' AND "productId" IS NOT NULL AND "mechanicId" IS NULL AND "wage" = 0) OR
  ("kind" = 'service' AND "productId" IS NULL AND "mechanicId" IS NOT NULL AND "cost" = 0)
);
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_payment_amount" CHECK (
  "status" <> 'PAID' OR
  ("method" = 'CASH' AND "tendered" >= "total") OR
  ("method" <> 'CASH' AND "tendered" = "total")
);
ALTER TABLE "CashEntry" ADD CONSTRAINT "CashEntry_reference" CHECK (
  NOT ("saleId" IS NOT NULL AND "wageId" IS NOT NULL) AND
  ("saleId" IS NULL OR ("kind" = 'INCOME' AND "category" = 'Penjualan')) AND
  ("wageId" IS NULL OR ("kind" = 'EXPENSE' AND "category" = 'Ongkos montir')) AND
  ("category" <> 'Penjualan' OR "saleId" IS NOT NULL) AND
  ("category" <> 'Ongkos montir' OR "wageId" IS NOT NULL)
);

CREATE INDEX "Sale_status_createdAt_id_idx" ON "Sale" ("status", "createdAt", "id");
CREATE INDEX "SaleLine_saleId_idx" ON "SaleLine" ("saleId");
CREATE INDEX "CashEntry_method_date_idx" ON "CashEntry" ("method", "date");
CREATE INDEX "CashEntry_date_createdAt_id_idx" ON "CashEntry" ("date", "createdAt", "id");

-- Refuse to hide pre-existing inconsistencies. Stock fixes require an explicit,
-- reviewed movement, never overwriting the operational balance silently.
DO $$ BEGIN
  IF EXISTS (
    SELECT p.id FROM "Product" p LEFT JOIN "StockMovement" m ON m."productId" = p.id
    GROUP BY p.id, p.stock HAVING p.stock <> COALESCE(SUM(m.quantity), 0)
  ) THEN RAISE EXCEPTION 'Stock ledger is inconsistent; reconcile before migration'; END IF;
END $$;

CREATE FUNCTION check_stock_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE product_id text; balance bigint; current_stock integer;
BEGIN
  IF TG_TABLE_NAME = 'Product' THEN product_id := COALESCE(NEW.id, OLD.id);
  ELSE product_id := COALESCE(NEW."productId", OLD."productId"); END IF;
  SELECT stock INTO current_stock FROM "Product" WHERE id = product_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COALESCE(SUM(quantity), 0) INTO balance FROM "StockMovement" WHERE "productId" = product_id;
  IF balance <> current_stock THEN
    RAISE EXCEPTION 'Stock balance must reconcile with its movement ledger' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER product_stock_ledger AFTER INSERT OR UPDATE ON "Product"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_stock_ledger();
CREATE CONSTRAINT TRIGGER movement_stock_ledger AFTER INSERT OR UPDATE OR DELETE ON "StockMovement"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_stock_ledger();

COMMIT;
