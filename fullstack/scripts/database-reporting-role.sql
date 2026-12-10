-- Apply as the database administrator. Grant this group to the dedicated
-- Streamlit login. The login must not own application tables or inherit DML.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'yonk_reporting') THEN
    CREATE ROLE yonk_reporting NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA workshop_reporting TO yonk_reporting;
GRANT SELECT ON ALL TABLES IN SCHEMA workshop_reporting TO yonk_reporting;
GRANT EXECUTE ON FUNCTION workshop_reporting.can_view(text) TO yonk_reporting;
