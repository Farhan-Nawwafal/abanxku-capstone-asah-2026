BEGIN;
-- A ledger row cannot move between owners and leave the former balance invalid.
CREATE FUNCTION immutable_ledger_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'StockMovement' THEN
    IF NEW."productId" IS DISTINCT FROM OLD."productId" THEN
      RAISE EXCEPTION 'A stock movement cannot change product' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'WageDay' THEN
    IF NEW."paymentId" IS DISTINCT FROM OLD."paymentId" OR NEW."mechanicId" IS DISTINCT FROM OLD."mechanicId" THEN
      RAISE EXCEPTION 'A covered payroll day cannot change owner' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stock_movement_owner BEFORE UPDATE ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION immutable_ledger_owner();
CREATE TRIGGER wage_day_owner BEFORE UPDATE ON "WageDay" FOR EACH ROW EXECUTE FUNCTION immutable_ledger_owner();

ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ModelJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ModelJob" FORCE ROW LEVEL SECURITY;
CREATE POLICY own_model_jobs ON "ModelJob" USING (
  "userId" = current_setting('yonk.user_id', true) OR current_setting('yonk.system', true) = 'on'
) WITH CHECK (
  "userId" = current_setting('yonk.user_id', true) OR current_setting('yonk.system', true) = 'on'
);
-- Read marking keeps the recipient unchanged; inserts are system-only.
CREATE POLICY notification_read ON "Notification" FOR SELECT USING (
  "userId" = current_setting('yonk.user_id', true) OR current_setting('yonk.system', true) = 'on'
);
CREATE POLICY notification_insert ON "Notification" FOR INSERT WITH CHECK (current_setting('yonk.system', true) = 'on');
CREATE POLICY notification_update ON "Notification" FOR UPDATE USING (
  "userId" = current_setting('yonk.user_id', true) OR current_setting('yonk.system', true) = 'on'
) WITH CHECK (
  "userId" = current_setting('yonk.user_id', true) OR current_setting('yonk.system', true) = 'on'
);
CREATE POLICY notification_delete ON "Notification" FOR DELETE USING (current_setting('yonk.system', true) = 'on');
COMMIT;
