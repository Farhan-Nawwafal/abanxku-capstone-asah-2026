BEGIN;

-- A receipt contributes once to each pair even when one item appears on
-- several lines or its printed name changes. Match the item_daily identity.
CREATE VIEW workshop_reporting.basket_pair_ids AS
WITH receipt_items AS (
  SELECT DISTINCT s.id AS sale_id,
         timezone('Asia/Jakarta', s."paidAt" AT TIME ZONE 'UTC')::date AS day,
         coalesce(l."productId", l.name) AS item_id
  FROM public."Sale" s
  JOIN public."SaleLine" l ON l."saleId" = s.id
  WHERE s.status = 'PAID' AND s."paidAt" IS NOT NULL
)
SELECT a.day, a.item_id AS first_id, b.item_id AS second_id, count(*) AS receipts
FROM receipt_items a
JOIN receipt_items b ON b.sale_id = a.sale_id AND a.item_id < b.item_id
GROUP BY a.day, a.item_id, b.item_id;

DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'yonk_reporting') THEN
    GRANT SELECT ON workshop_reporting.basket_pair_ids TO yonk_reporting;
  END IF;
END $$;

COMMIT;
