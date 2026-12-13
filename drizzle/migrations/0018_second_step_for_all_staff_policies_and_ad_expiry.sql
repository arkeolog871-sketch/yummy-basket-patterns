-- Kurucu/admin rolüne dayanan bütün satır kuralları ikinci adımı da şart koşar.
DO $$
DECLARE
  p record;
  stmt text;
  old_path text := current_setting('search_path');
  pattern constant text := 'has_role\(auth\.uid\(\), ''(founder|admin)''::app_role\)';
  gated constant text := '(public.has_role(auth.uid(), ''\1''::public.app_role) AND public.founder_second_step_ok())';
BEGIN
  PERFORM set_config('search_path', 'public', true);
  FOR p IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
      AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ pattern
      AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) !~ 'founder_second_step_ok'
  LOOP
    stmt := format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    IF p.qual IS NOT NULL THEN
      stmt := stmt || ' USING (' || regexp_replace(p.qual, pattern, gated, 'g') || ')';
    END IF;
    IF p.with_check IS NOT NULL THEN
      stmt := stmt || ' WITH CHECK (' || regexp_replace(p.with_check, pattern, gated, 'g') || ')';
    END IF;
    EXECUTE stmt;
  END LOOP;
  PERFORM set_config('search_path', old_path, true);
END $$;

-- Süresi dolan reklamı kapatma yalnız sunucudan çalışır.
REVOKE ALL ON FUNCTION public.expire_stale_advertisements() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_advertisements() TO service_role;