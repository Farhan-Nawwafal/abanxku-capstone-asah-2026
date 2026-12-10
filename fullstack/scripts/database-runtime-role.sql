-- Run once as the migration administrator, after prisma migrate deploy.
-- Set the password interactively with psql: \password yonk_runtime
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'yonk_runtime') THEN
    CREATE ROLE yonk_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO yonk_runtime', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO yonk_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  "User", "Session", "PasswordReset", "LoginAttempt", "Product", "StockMovement",
  "Sale", "SaleLine", "Mechanic", "WagePayment", "CashEntry", "CashClose", "AuditLog",
  "WageDay", "WorkshopSettings", "Notification", "ModelJob"
TO yonk_runtime;
ALTER ROLE yonk_runtime LOGIN;
-- No schema ownership, CREATE, TRUNCATE, migration or BYPASSRLS privileges.
