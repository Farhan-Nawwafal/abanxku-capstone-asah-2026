BEGIN;
CREATE INDEX "SaleLine_productId_saleId_idx" ON "SaleLine"("productId", "saleId");
-- Recover the last known completion date under the application's recorded action name.
UPDATE "Sale" s SET "updatedAt" = history.modified
FROM (SELECT entity, max("createdAt") AS modified FROM "AuditLog"
      WHERE action = 'COMPLETE_SERVICE' GROUP BY entity) AS history
WHERE s.id = history.entity AND s."updatedAt" < history.modified;
COMMIT;
