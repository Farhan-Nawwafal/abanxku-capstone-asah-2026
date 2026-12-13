BEGIN;
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_content";
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_content" CHECK (
  severity IN ('info','success','warning','danger') AND
  category IN ('stok','kasir','montir','keuangan','analisis','pengaturan') AND
  (
    href IN ('/stok','/kasir','/montir','/keuangan','/analisis','/pengaturan') OR
    (source = 'SYSTEM' AND category = 'kasir' AND href ~ '^/kasir[?]nota=[A-Za-z0-9_-]{1,100}$') OR
    (source = 'SYSTEM' AND category = 'montir' AND href ~ '^/montir[?]montir=[A-Za-z0-9_-]{1,100}#pekerjaan$')
  ) AND
  length(title) BETWEEN 1 AND 120 AND length(body) BETWEEN 1 AND 1200 AND
  (source <> 'MODEL' OR "modelVersion" IS NOT NULL)
);
COMMIT;
