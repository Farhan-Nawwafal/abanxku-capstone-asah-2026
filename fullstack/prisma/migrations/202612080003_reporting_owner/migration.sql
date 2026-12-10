CREATE OR REPLACE FUNCTION workshop_reporting.can_view(viewer_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM public."User" WHERE email = lower(viewer_email)
                 AND status = 'ACTIVE' AND role = 'OWNER')
$$;

CREATE INDEX "CashEntry_recordedById_date_idx" ON "CashEntry" ("recordedById", "date");
