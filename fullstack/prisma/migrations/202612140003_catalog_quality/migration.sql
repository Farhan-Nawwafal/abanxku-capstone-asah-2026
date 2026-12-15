BEGIN;

CREATE FUNCTION public.catalog_sku_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT upper(regexp_replace(value, '[[:space:]]+', '', 'g')) $$;

CREATE FUNCTION public.catalog_text_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT lower(btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g'))) $$;

ALTER TABLE "Product" ADD COLUMN "needsReview" boolean NOT NULL DEFAULT false;

-- Mark every member of an ambiguous group. IDs, balances, values and history survive.
WITH catalog AS (
  SELECT id, count(*) OVER (PARTITION BY catalog_sku_key(sku)) AS sku_count,
         count(*) FILTER (WHERE active) OVER (
           PARTITION BY catalog_text_key(name), catalog_text_key(category),
                        catalog_text_key(unit), catalog_text_key(location)
         ) AS matching_bins
  FROM "Product"
)
UPDATE "Product" p SET "needsReview" = true FROM catalog c WHERE c.id = p.id AND (
  p."buyPrice" NOT BETWEEN 3000 AND 35000000 OR p."sellPrice" NOT BETWEEN 3000 AND 35000000
  OR p.sku !~ '^[A-Za-z0-9_-]{1,40}$' OR catalog_text_key(p.name) = '' OR length(p.name) > 120
  OR catalog_text_key(p.category) = '' OR length(p.category) > 60
  OR catalog_text_key(p.unit) = '' OR length(p.unit) > 16
  OR catalog_text_key(p.location) = '' OR length(p.location) > 60 OR p."minStock" > 100000
  OR c.sku_count > 1 OR (p.active AND c.matching_bins > 1)
);

-- Run the existing deferred stock-ledger check before altering the catalog table.
SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE "Product" ADD CONSTRAINT "Product_catalog_fields" CHECK ("needsReview" OR (
  "buyPrice" BETWEEN 3000 AND 35000000 AND "sellPrice" BETWEEN 3000 AND 35000000
  AND sku ~ '^[A-Za-z0-9_-]{1,40}$'
  AND catalog_text_key(name) <> '' AND length(name) <= 120
  AND catalog_text_key(category) <> '' AND length(category) <= 60
  AND catalog_text_key(unit) <> '' AND length(unit) <= 16
  AND catalog_text_key(location) <> '' AND length(location) <= 60 AND "minStock" <= 100000
));

-- The existing exact-SKU index still covers all active and archived legacy rows.
CREATE UNIQUE INDEX "Product_clean_sku_key" ON "Product" (catalog_sku_key(sku)) WHERE NOT "needsReview";
CREATE UNIQUE INDEX "Product_clean_bin_key" ON "Product" (
  catalog_text_key(name), catalog_text_key(category), catalog_text_key(unit), catalog_text_key(location)
) WHERE active AND NOT "needsReview";

-- Only the migration may grant a legacy exception, and new items cannot reserve an ambiguous key.
CREATE FUNCTION public.guard_catalog_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."needsReview" THEN
    IF TG_OP = 'INSERT' OR NOT OLD."needsReview" OR
       ROW(NEW.sku, NEW.name, NEW.category, NEW.unit, NEW.location, NEW."buyPrice", NEW."sellPrice", NEW."minStock")
       IS DISTINCT FROM ROW(OLD.sku, OLD.name, OLD.category, OLD.unit, OLD.location, OLD."buyPrice", OLD."sellPrice", OLD."minStock") THEN
      RAISE EXCEPTION 'A catalog correction must clear the review flag and pass validation' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT FROM "Product" p WHERE p."needsReview" AND p.id <> NEW.id AND (
      catalog_sku_key(p.sku) = catalog_sku_key(NEW.sku) OR
      (p.active AND NEW.active AND
       ROW(catalog_text_key(p.name), catalog_text_key(p.category), catalog_text_key(p.unit), catalog_text_key(p.location)) =
       ROW(catalog_text_key(NEW.name), catalog_text_key(NEW.category), catalog_text_key(NEW.unit), catalog_text_key(NEW.location)))
    )
  ) THEN
    RAISE EXCEPTION 'Catalog identity is already reserved by a record requiring review' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Product_guard_catalog_identity" BEFORE INSERT OR UPDATE OF
  sku, name, category, unit, location, "needsReview", active, "buyPrice", "sellPrice", "minStock"
  ON "Product" FOR EACH ROW EXECUTE FUNCTION public.guard_catalog_identity();

-- Preserve previous purchases exactly while enforcing the policy for every new receipt.
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_receipt_price"
  CHECK (kind <> 'IN' OR ("unitCost" IS NOT NULL AND "unitCost" BETWEEN 3000 AND 35000000)) NOT VALID;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM "StockMovement" WHERE kind = 'IN' AND ("unitCost" IS NULL OR "unitCost" NOT BETWEEN 3000 AND 35000000)) THEN
    ALTER TABLE "StockMovement" VALIDATE CONSTRAINT "StockMovement_receipt_price";
  END IF;
END $$;

CREATE OR REPLACE VIEW workshop_reporting.inventory AS
SELECT sku, name, category, location, unit, stock, "minStock" AS minimum,
       "buyPrice" AS buy_price, "sellPrice" AS sell_price,
       stock::bigint * "buyPrice" AS stock_value,
       CASE WHEN stock <= "minStock" THEN 'Perlu restok' ELSE 'Aman' END AS status,
       "updatedAt" AS updated_at
FROM public."Product" WHERE active AND NOT "needsReview";

COMMIT;
