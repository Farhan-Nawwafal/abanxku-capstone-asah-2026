BEGIN;

CREATE VIEW workshop_reporting.paid_item_lines AS
SELECT 'live:' || s.id AS sale_id,
       timezone('Asia/Jakarta', s."paidAt" AT TIME ZONE 'UTC')::date AS day,
       extract(hour FROM timezone('Asia/Jakarta', s."paidAt" AT TIME ZONE 'UTC'))::int AS hour,
       coalesce(l."productId", l.name) AS item_id, l.name, l.category,
       l.quantity AS units,
       l.subtotal - coalesce(s.discount::numeric * l.subtotal / nullif(s.subtotal, 0), 0) AS revenue,
       l.quantity::bigint * l.cost AS cogs
FROM public."Sale" s
JOIN public."SaleLine" l ON l."saleId" = s.id
WHERE s.status = 'PAID' AND s."paidAt" IS NOT NULL;

DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'yonk_reporting') THEN
    GRANT SELECT ON workshop_reporting.paid_item_lines TO yonk_reporting;
  END IF;
END $$;

COMMIT;
