-- Apply after schema.sql and migration_admin_only_rls.sql in Supabase SQL Editor.
-- Existing page views remain intact. Old rows deliberately keep visitor_id = NULL.
BEGIN;

CREATE TABLE IF NOT EXISTS public.page_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  path TEXT NOT NULL,
  referrer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.page_views ADD COLUMN IF NOT EXISTS visitor_id UUID;
CREATE INDEX IF NOT EXISTS page_views_created_at_idx ON public.page_views (created_at);

ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;
-- Replace only this table's policies, including any old public SELECT policy.
DO $$
DECLARE policy_row RECORD;
BEGIN
  FOR policy_row IN SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'page_views'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.page_views', policy_row.policyname);
  END LOOP;
END;
$$;

CREATE POLICY analytics_admin_read ON public.page_views
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY analytics_public_insert ON public.page_views
  FOR INSERT TO anon, authenticated WITH CHECK (
    -- Allow the previous app version to keep recording views during deployment.
    length(path) BETWEEN 1 AND 2048
    AND path LIKE '/%' AND path NOT LIKE '//%'
    AND path !~ '^/(admin|api)(/|$)'
    AND (referrer IS NULL OR length(referrer) <= 2048)
    AND created_at BETWEEN now() - interval '1 minute' AND now() + interval '1 minute'
    AND NOT public.is_admin()
  );
REVOKE ALL ON public.page_views FROM anon, authenticated;
GRANT INSERT ON public.page_views TO anon, authenticated;
GRANT SELECT ON public.page_views TO authenticated;
-- Some existing installations use a serial id rather than UUID.
DO $$
DECLARE id_sequence TEXT;
BEGIN
  id_sequence := pg_get_serial_sequence('public.page_views', 'id');
  IF id_sequence IS NOT NULL THEN
    EXECUTE format('GRANT USAGE ON SEQUENCE %s TO anon, authenticated', id_sequence);
  END IF;
END;
$$;

INSERT INTO public.site_settings (key, value)
VALUES ('analytics_tracking', jsonb_build_object('visitor_tracking_started_at', now()))
ON CONFLICT (key) DO NOTHING;

-- Old trackers stored encoded paths. Decode once so old and new rows rank together.
CREATE OR REPLACE FUNCTION public.analytics_path(raw_path TEXT)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE STRICT
SET search_path = public
AS $$
DECLARE result TEXT := split_part(split_part(raw_path, '?', 1), '#', 1);
  token TEXT[];
BEGIN
  FOR token IN SELECT regexp_matches(result, '((?:%[0-9a-fA-F]{2})+)', 'g') LOOP
    BEGIN
      result := replace(result, token[1], convert_from(decode(replace(token[1], '%', ''), 'hex'), 'UTF8'));
    EXCEPTION WHEN OTHERS THEN
      -- Malformed historical URLs stay readable instead of breaking the report.
      NULL;
    END;
  END LOOP;
  RETURN coalesce(nullif(rtrim(result, '/'), ''), '/');
END;
$$;
REVOKE ALL ON FUNCTION public.analytics_path(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.analytics_path(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.analytics_report(
  range_start TIMESTAMPTZ,
  range_end TIMESTAMPTZ,
  category TEXT DEFAULT 'projects'
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public
AS $$
DECLARE report JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF range_start IS NULL OR range_end IS NULL OR range_end < range_start
     OR range_end - range_start > interval '367 days'
     OR category NOT IN ('projects', 'logs', 'all') OR category IS NULL THEN
    RAISE EXCEPTION 'Invalid analytics range or category' USING ERRCODE = '22023';
  END IF;

  WITH filtered AS MATERIALIZED (
    SELECT public.analytics_path(p.path) AS path, p.referrer, p.visitor_id
    FROM public.page_views p
    WHERE p.created_at >= range_start AND p.created_at < range_end
      AND p.path !~ '^/(admin|api)(/|$)'
  ), canonical AS MATERIALIZED (
    -- Keep legacy /portfolio/<uuid> links together with the project's current key.
    SELECT coalesce('/portfolio/' || coalesce(pr.project_key, pr.id::TEXT), f.path) AS path,
      coalesce(pr.title, l.title) AS title, f.referrer, f.visitor_id
    FROM filtered f
    LEFT JOIN LATERAL (
      SELECT p.id, p.project_key, p.title FROM public.projects p
      WHERE f.path = '/portfolio/' || p.id::TEXT OR f.path = '/portfolio/' || p.project_key
      ORDER BY (f.path = '/portfolio/' || p.id::TEXT) DESC
      LIMIT 1
    ) pr ON true
    LEFT JOIN public.logs l ON f.path = '/log/' || l.slug
    WHERE f.path !~ '^/(admin|api)(/|$)'
  ), ranked AS (
    SELECT c.path, max(c.title) AS title, count(*) AS views, count(DISTINCT c.visitor_id) AS visitors
    FROM canonical c
    WHERE category = 'all'
      OR (category = 'projects' AND c.path ~ '^/portfolio/[^/]+$')
      OR (category = 'logs' AND c.path ~ '^/log/[^/]+$')
    GROUP BY c.path
    ORDER BY views DESC, c.path ASC
    LIMIT 10
  ), source_hosts AS (
    SELECT lower(substring(referrer FROM '^https?://([^/:?#]+)')) AS host
    FROM canonical
  ), sources AS (
    SELECT CASE WHEN host IN ('huni2-popol.vercel.app', 'localhost', '127.0.0.1')
      THEN NULL ELSE host END AS source, count(*) AS views
    FROM source_hosts
    GROUP BY 1
    ORDER BY views DESC, source ASC NULLS LAST
    LIMIT 8
  )
  SELECT jsonb_build_object(
    'views', (SELECT count(*) FROM canonical),
    'visitors', (SELECT count(DISTINCT visitor_id) FROM canonical),
    'tracked_views', (SELECT count(visitor_id) FROM canonical),
    'tracking_started_at', (SELECT value ->> 'visitor_tracking_started_at'
      FROM public.site_settings WHERE key = 'analytics_tracking'),
    'ranking', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.views DESC, r.path ASC) FROM ranked r), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.views DESC, s.source ASC NULLS LAST) FROM sources s), '[]'::jsonb)
  ) INTO report;
  RETURN report;
END;
$$;

REVOKE ALL ON FUNCTION public.analytics_report(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.analytics_report(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;

COMMIT;
