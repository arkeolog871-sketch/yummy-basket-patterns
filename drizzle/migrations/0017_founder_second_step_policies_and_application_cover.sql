-- İkinci adım: assertFounder ile aynı kural (aal2, ya da TOTP kayıtlı değil, ya da son 5 dk içinde yedek kod).
CREATE OR REPLACE FUNCTION public.founder_second_step_ok()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    OR NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid() AND f.factor_type = 'totp' AND f.status = 'verified'
    )
    OR EXISTS (
      SELECT 1 FROM public.founder_backup_codes b
      WHERE b.user_id = auth.uid() AND b.used_at > now() - interval '5 minutes'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.founder_second_step_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.founder_second_step_ok() TO authenticated, service_role;

ALTER POLICY orders_founder_select ON public.orders
  USING (public.has_role(auth.uid(), 'founder'::public.app_role) AND public.founder_second_step_ok());

ALTER POLICY advertisements_founder_all ON public.advertisements
  USING (public.has_role(auth.uid(), 'founder'::public.app_role) AND public.founder_second_step_ok())
  WITH CHECK (public.has_role(auth.uid(), 'founder'::public.app_role) AND public.founder_second_step_ok());

ALTER POLICY "Founders can view app errors" ON public.app_errors
  USING (public.has_role(auth.uid(), 'founder'::public.app_role) AND public.founder_second_step_ok());
ALTER POLICY "Founders can update app errors" ON public.app_errors
  USING (public.has_role(auth.uid(), 'founder'::public.app_role) AND public.founder_second_step_ok())
  WITH CHECK (public.has_role(auth.uid(), 'founder'::public.app_role) AND public.founder_second_step_ok());
ALTER POLICY "Founders can delete app errors" ON public.app_errors
  USING (public.has_role(auth.uid(), 'founder'::public.app_role) AND public.founder_second_step_ok());

-- Onaylanmamış başvurunun kapak görseli herkese açık sunulmaz.
CREATE OR REPLACE FUNCTION public.media_object_servable(p_bucket text, p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH target AS (
    SELECT '/api/public/media/' || p_bucket || '/' || p_path AS url
  )
  SELECT
    EXISTS (SELECT 1 FROM public.restaurants r, target t WHERE r.cover_image_url = t.url OR r.logo_url = t.url)
    OR EXISTS (SELECT 1 FROM public.business_media m, target t WHERE m.url = t.url)
    OR EXISTS (SELECT 1 FROM public.menu_items i, target t WHERE i.image_url = t.url)
    OR EXISTS (SELECT 1 FROM public.advertisements a, target t WHERE a.image_url = t.url)
    OR EXISTS (SELECT 1 FROM public.product_catalog c, target t WHERE c.image_url = t.url)
    OR EXISTS (
      SELECT 1 FROM public.site_settings s, target t
      WHERE s.logo_url = t.url OR s.favicon_url = t.url OR s.banner_url = t.url
    )
    -- Yeni yüklenen dosya kaydedilene kadar önizlenebilsin.
    OR EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = p_bucket
        AND o.name = p_path
        AND o.created_at > now() - interval '2 hours'
    );
$$;