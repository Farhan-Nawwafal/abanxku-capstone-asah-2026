BEGIN;
CREATE TYPE "ServiceProgress" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE');
ALTER TABLE "SaleLine" ADD COLUMN progress "ServiceProgress";
UPDATE "SaleLine" l SET progress = CASE WHEN s.status IN ('COMPLETED','PAID')
  THEN 'DONE'::"ServiceProgress" ELSE 'PENDING'::"ServiceProgress" END
FROM "Sale" s WHERE l."saleId" = s.id AND l.kind = 'service';
CREATE FUNCTION initialize_service_progress() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'service' AND NEW.progress IS NULL THEN
    SELECT CASE WHEN status IN ('COMPLETED','PAID') THEN 'DONE'::"ServiceProgress"
      ELSE 'PENDING'::"ServiceProgress" END INTO NEW.progress FROM "Sale" WHERE id = NEW."saleId";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_progress_default BEFORE INSERT ON "SaleLine"
  FOR EACH ROW EXECUTE FUNCTION initialize_service_progress();
ALTER TABLE "SaleLine" ADD CONSTRAINT service_progress_kind CHECK ((kind = 'service') = (progress IS NOT NULL));
COMMIT;
