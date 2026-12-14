-- Apply as the database administrator. Grant this group to the dedicated
-- Streamlit login. The login must not own application tables or inherit DML.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'yonk_reporting') THEN
    CREATE ROLE yonk_reporting NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA workshop_reporting TO yonk_reporting;
GRANT SELECT ON workshop_reporting.sales_hourly,
                workshop_reporting.paid_item_lines,
                workshop_reporting.item_daily,
                workshop_reporting.basket_pairs,
                workshop_reporting.basket_pair_ids,
                workshop_reporting.stock_status,
                workshop_reporting.inventory,
                workshop_reporting.expense_daily TO yonk_reporting;
GRANT EXECUTE ON FUNCTION workshop_reporting.can_view(text) TO yonk_reporting;
