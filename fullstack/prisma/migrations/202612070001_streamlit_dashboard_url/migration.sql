BEGIN;

ALTER TABLE "WorkshopSettings" ALTER COLUMN "streamlitUrl"
  SET DEFAULT 'https://dashboard-bengkel-terus-jaya-motor.streamlit.app/';

UPDATE "WorkshopSettings"
SET "streamlitUrl" = regexp_replace(
  "streamlitUrl", '^https://dashboard-bengkel-terus-jaya\.streamlit\.app',
  'https://dashboard-bengkel-terus-jaya-motor.streamlit.app', 'i'
)
WHERE "streamlitUrl" ~* '^https://dashboard-bengkel-terus-jaya\.streamlit\.app([/?#]|$)';

COMMIT;
