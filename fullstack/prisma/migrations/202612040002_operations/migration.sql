BEGIN;

-- CreateEnum
CREATE TYPE "PayCycle" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "NotificationSource" AS ENUM ('SYSTEM', 'MODEL');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- AlterTable
ALTER TABLE "Mechanic" ADD COLUMN     "monthlyMinimum" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "payCycle" "PayCycle" NOT NULL DEFAULT 'DAILY',
ADD COLUMN     "weeklyMinimum" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "WagePayment" ADD COLUMN     "cycle" "PayCycle" NOT NULL DEFAULT 'DAILY',
ADD COLUMN     "periodStart" TEXT;
UPDATE "WagePayment" SET "periodStart" = "date";
ALTER TABLE "WagePayment" ALTER COLUMN "periodStart" SET NOT NULL;

-- CreateTable
CREATE TABLE "WageDay" (
    "id" TEXT NOT NULL,
    "mechanicId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,

    CONSTRAINT "WageDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkshopSettings" (
    "id" TEXT NOT NULL DEFAULT 'workshop',
    "name" TEXT NOT NULL DEFAULT 'Terus Jaya Motor',
    "address" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "heroTitle" TEXT NOT NULL DEFAULT 'Bengkel dalam kendali.',
    "heroSubtitle" TEXT NOT NULL DEFAULT 'Pantau aktivitas, stok, dan transaksi bengkel Anda hari ini.',
    "announcement" TEXT NOT NULL DEFAULT '',
    "invoiceFooter" TEXT NOT NULL DEFAULT 'Terima kasih telah mempercayakan kendaraan Anda kepada kami.',
    "closingTime" TEXT NOT NULL DEFAULT '17:00',
    "streamlitUrl" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkshopSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "source" "NotificationSource" NOT NULL DEFAULT 'SYSTEM',
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'info',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "modelVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "input" JSONB NOT NULL,
    "output" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "claimedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModelJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WageDay_paymentId_idx" ON "WageDay"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "WageDay_mechanicId_date_key" ON "WageDay"("mechanicId", "date");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_id_idx" ON "Notification"("userId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_eventKey_key" ON "Notification"("userId", "eventKey");

-- CreateIndex
CREATE INDEX "ModelJob_status_createdAt_idx" ON "ModelJob"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ModelJob_userId_eventKey_key" ON "ModelJob"("userId", "eventKey");

-- AddForeignKey
ALTER TABLE "WageDay" ADD CONSTRAINT "WageDay_mechanicId_fkey" FOREIGN KEY ("mechanicId") REFERENCES "Mechanic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WageDay" ADD CONSTRAINT "WageDay_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "WagePayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelJob" ADD CONSTRAINT "ModelJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "WageDay" (id, "mechanicId", date, "paymentId")
SELECT 'legacy-' || id, "mechanicId", date, id FROM "WagePayment";

ALTER TABLE "Mechanic" ADD CONSTRAINT "Mechanic_period_minimum" CHECK ("weeklyMinimum" >= 0 AND "monthlyMinimum" >= 0);
ALTER TABLE "WagePayment" ADD CONSTRAINT "WagePayment_period" CHECK (
  "periodStart"::date <= date::date AND date::date - "periodStart"::date <= 30 AND
  (cycle <> 'DAILY' OR "periodStart" = date)
);
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_content" CHECK (
  severity IN ('info','success','warning','danger') AND
  category IN ('stok','kasir','montir','keuangan','analisis','pengaturan') AND
  href IN ('/stok','/kasir','/montir','/keuangan','/analisis','/pengaturan') AND
  length(title) BETWEEN 1 AND 120 AND length(body) BETWEEN 1 AND 1200 AND
  (source <> 'MODEL' OR "modelVersion" IS NOT NULL)
);
ALTER TABLE "WorkshopSettings" ADD CONSTRAINT "WorkshopSettings_singleton" CHECK (id = 'workshop');

-- Unique mechanic+day prevents overlapping daily, weekly and monthly payments.
-- Deferred coverage checks also protect writes made outside the application.
CREATE FUNCTION check_wage_coverage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE payment_id text; p "WagePayment"; covered integer;
BEGIN
  IF TG_TABLE_NAME = 'WagePayment' THEN payment_id := COALESCE(NEW.id, OLD.id);
  ELSE payment_id := COALESCE(NEW."paymentId", OLD."paymentId"); END IF;
  SELECT * INTO p FROM "WagePayment" WHERE id = payment_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COUNT(*) INTO covered FROM "WageDay"
    WHERE "paymentId" = p.id AND "mechanicId" = p."mechanicId" AND date >= p."periodStart" AND date <= p.date;
  IF covered <> (p.date::date - p."periodStart"::date + 1) OR EXISTS (
    SELECT 1 FROM "WageDay" WHERE "paymentId" = p.id AND
      ("mechanicId" <> p."mechanicId" OR date < p."periodStart" OR date > p.date)
  ) THEN RAISE EXCEPTION 'Payroll coverage must match the complete payment period' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_coverage AFTER INSERT OR UPDATE ON "WagePayment"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_wage_coverage();
CREATE CONSTRAINT TRIGGER wage_day_coverage AFTER INSERT OR UPDATE OR DELETE ON "WageDay"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_wage_coverage();

CREATE TRIGGER notify_workshop_change AFTER INSERT OR UPDATE OR DELETE ON "WorkshopSettings"
  FOR EACH STATEMENT EXECUTE FUNCTION notify_workshop_change();
CREATE TRIGGER notify_workshop_change AFTER INSERT ON "Notification"
  FOR EACH STATEMENT EXECUTE FUNCTION notify_workshop_change();
CREATE TRIGGER notify_workshop_change AFTER UPDATE ON "ModelJob"
  FOR EACH STATEMENT EXECUTE FUNCTION notify_workshop_change();

COMMIT;

