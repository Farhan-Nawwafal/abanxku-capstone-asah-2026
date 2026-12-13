BEGIN;

CREATE VIEW workshop_reporting.inventory AS
SELECT sku, name, category, location, unit, stock, "minStock" AS minimum,
       "buyPrice" AS buy_price, "sellPrice" AS sell_price,
       stock::bigint * "buyPrice" AS stock_value,
       CASE WHEN stock <= "minStock" THEN 'Perlu restok' ELSE 'Aman' END AS status,
       "updatedAt" AS updated_at
FROM public."Product" WHERE active;

CREATE OR REPLACE VIEW workshop_reporting.stock_status AS
SELECT status, count(*) AS products FROM workshop_reporting.inventory GROUP BY status;

DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'yonk_reporting') THEN
    GRANT SELECT ON workshop_reporting.inventory TO yonk_reporting;
  END IF;
END $$;

COMMIT;
