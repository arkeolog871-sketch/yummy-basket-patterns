DROP POLICY IF EXISTS site_settings_founder_write ON public.site_settings;
REVOKE INSERT, UPDATE, DELETE ON public.site_settings FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.site_settings FROM anon;