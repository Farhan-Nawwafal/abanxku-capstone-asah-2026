BEGIN;

ALTER TABLE "WorkshopSettings" ALTER COLUMN "streamlitUrl"
  SET DEFAULT 'https://dashboard-bengkel-terus-jaya.streamlit.app/';
UPDATE "WorkshopSettings"
SET "streamlitUrl" = 'https://dashboard-bengkel-terus-jaya.streamlit.app/'
WHERE "streamlitUrl" = '';

CREATE SCHEMA workshop_reporting;
REVOKE ALL ON SCHEMA workshop_reporting FROM PUBLIC;

-- Prisma stores timestamps as UTC timestamp without time zone.
CREATE VIEW workshop_reporting.sales_hourly AS
SELECT timezone('Asia/Jakarta', s."paidAt" AT TIME ZONE 'UTC')::date AS day,
       extract(hour FROM timezone('Asia/Jakarta', s."paidAt" AT TIME ZONE 'UTC'))::int AS hour,
       count(*) AS receipts, sum(s.total) AS revenue,
       sum(lines.units) AS units, sum(lines.cogs) AS cogs
FROM public."Sale" s
JOIN (
  SELECT "saleId", sum(quantity) AS units, sum(quantity::bigint * cost) AS cogs
  FROM public."SaleLine" GROUP BY "saleId"
) lines ON lines."saleId" = s.id
WHERE s.status = 'PAID' AND s."paidAt" IS NOT NULL
GROUP BY 1, 2;

CREATE VIEW workshop_reporting.item_daily AS
SELECT timezone('Asia/Jakarta', s."paidAt" AT TIME ZONE 'UTC')::date AS day,
       coalesce(l."productId", l.name) AS item_id, l.name, l.category,
       sum(l.quantity) AS units,
       sum(l.subtotal - coalesce(s.discount::numeric * l.subtotal / nullif(s.subtotal, 0), 0)) AS revenue
FROM public."SaleLine" l JOIN public."Sale" s ON s.id = l."saleId"
WHERE s.status = 'PAID' AND s."paidAt" IS NOT NULL GROUP BY 1, 2, 3, 4;

CREATE VIEW workshop_reporting.basket_pairs AS
WITH items AS (
  SELECT DISTINCT s.id, timezone('Asia/Jakarta', s."paidAt" AT TIME ZONE 'UTC')::date AS day,
         coalesce(l."productId", l.name) AS item_id, l.name
  FROM public."Sale" s JOIN public."SaleLine" l ON l."saleId" = s.id
  WHERE s.status = 'PAID' AND s."paidAt" IS NOT NULL
)
SELECT a.day, a.name AS first_item, b.name AS second_item, count(DISTINCT a.id) AS receipts
FROM items a JOIN items b ON b.id = a.id AND b.item_id > a.item_id
GROUP BY 1, 2, 3;

CREATE VIEW workshop_reporting.stock_status AS
SELECT CASE WHEN stock <= "minStock" THEN 'Perlu restok' ELSE 'Aman' END AS status,
       count(*) AS products FROM public."Product" WHERE active GROUP BY 1;

CREATE VIEW workshop_reporting.expense_daily AS
SELECT date::date AS day, sum(amount) AS expense FROM public."CashEntry"
WHERE kind = 'EXPENSE' GROUP BY 1;

CREATE FUNCTION workshop_reporting.can_view(viewer_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM public."User" WHERE email = lower(viewer_email)
                 AND status = 'ACTIVE' AND role IN ('OWNER','CASHIER'))
$$;
REVOKE ALL ON FUNCTION workshop_reporting.can_view(text) FROM PUBLIC;
COMMIT;
