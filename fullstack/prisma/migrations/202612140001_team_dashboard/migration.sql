-- Inherit the team's deployment URL when the original default was in use.
-- An explicitly disabled dashboard ('') and custom addresses retain their meaning.
ALTER TABLE "WorkshopSettings" ALTER COLUMN "streamlitUrl" DROP DEFAULT,
                              ALTER COLUMN "streamlitUrl" DROP NOT NULL;
UPDATE "WorkshopSettings"
SET "streamlitUrl" = NULL
WHERE "streamlitUrl" IN (
    'https://dashboard-bengkel-terus-jaya-motor.streamlit.app',
    'https://dashboard-bengkel-terus-jaya-motor.streamlit.app/'
);
