-- PostgreSQL examples. Bind $1/$2/$3 through a parameterized client.
-- Live revenue and distinct paid notes, inclusive start/exclusive end timestamp.
SELECT COUNT(*) AS transactions, COALESCE(SUM("total"), 0) AS revenue
FROM "Sale"
WHERE "status" = 'PAID' AND "paidAt" >= $1 AND "paidAt" < $2;

-- Low stock snapshot. No join to sale lines, avoiding duplicated product balances.
SELECT "sku", "name", "location", "stock", "minStock",
       GREATEST(1, 2 * "minStock" - "stock") AS suggested_quantity
FROM "Product"
WHERE "active" AND "stock" <= "minStock"
ORDER BY "stock", "name";

-- Daily earned wage for one mechanic. The minimum is applied once after aggregation.
SELECT COALESCE(SUM(l."wage"), 0) AS earned
FROM "SaleLine" l
JOIN "Sale" s ON s."id" = l."saleId"
WHERE l."mechanicId" = $1 AND s."status" = 'PAID'
  AND s."paidAt" >= $2 AND s."paidAt" < $3;

-- Physical cash only; payment method is explicit.
SELECT COALESCE(SUM(CASE WHEN "kind" = 'INCOME' THEN "amount" ELSE -"amount" END),0) AS cash_balance
FROM "CashEntry"
WHERE "method" = 'CASH' AND "date" <= $1;
