-- Inherit the current deployment when a previous system dashboard root is stored.
UPDATE "WorkshopSettings"
SET "streamlitUrl" = NULL
WHERE lower("streamlitUrl") IN (
  'https://dashboard-bengkel-terus-jaya.streamlit.app',
  'https://dashboard-bengkel-terus-jaya.streamlit.app/',
  'https://dashboard-bengkel-terus-jaya-motor.streamlit.app',
  'https://dashboard-bengkel-terus-jaya-motor.streamlit.app/'
);
