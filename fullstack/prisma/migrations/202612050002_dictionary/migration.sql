BEGIN;
ALTER TABLE "StockMovement"
  ADD COLUMN "supplier" TEXT,
  ADD COLUMN "unitCost" INTEGER,
  ADD COLUMN "purchaseDate" TEXT,
  ADD COLUMN "recordedById" TEXT REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT purchase_fields CHECK (
    num_nonnulls(supplier, "unitCost", "purchaseDate") = 0 OR
    (kind = 'IN' AND num_nonnulls(supplier, "unitCost", "purchaseDate", "recordedById") = 4
      AND length(trim(supplier)) > 0 AND "unitCost" >= 0 AND "purchaseDate" ~ '^\d{4}-\d{2}-\d{2}$')
  );
ALTER TABLE "CashEntry"
  ADD COLUMN "recordedById" TEXT REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "purchaseMovementId" TEXT REFERENCES "StockMovement"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT purchase_cash_reference CHECK ("purchaseMovementId" IS NULL OR
    (kind = 'EXPENSE' AND category = 'Pembelian stok' AND "saleId" IS NULL AND "wageId" IS NULL));
CREATE UNIQUE INDEX "CashEntry_purchaseMovementId_key" ON "CashEntry"("purchaseMovementId");
UPDATE "CashEntry" c SET "recordedById" = a."userId"
FROM "AuditLog" a WHERE (a.action = 'CREATE_CASH' AND c.id = a.entity)
   OR (a.action = 'PAY_WAGE' AND c."wageId" = a.entity)
   OR (a.action = 'PAY_SALE' AND c."saleId" = a.entity);
-- Historical records only carry the last timestamp that can be established.
ALTER TABLE "Sale" ADD COLUMN "updatedAt" TIMESTAMP(3);
UPDATE "Sale" SET "updatedAt" = greatest("createdAt", "paidAt");
UPDATE "Sale" s SET "updatedAt" = greatest(s."updatedAt", history.modified)
FROM (SELECT entity, max("createdAt") AS modified FROM "AuditLog"
      WHERE action IN ('CREATE_SALE','PAY_SALE','VOID_DRAFT','COMPLETE_SALE') GROUP BY entity) history
WHERE history.entity = s.id;
ALTER TABLE "Sale" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "updatedAt" SET NOT NULL;
COMMIT;
