CREATE OR REPLACE FUNCTION public.get_public_site_settings()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'id', s.id,
    'brand_name', s.brand_name,
    'primary_color', s.primary_color,
    'accent_color', s.accent_color,
    'secondary_color', s.secondary_color,
    'background_color', s.background_color,
    'warm_color', s.warm_color,
    'logo_url', s.logo_url,
    'favicon_url', s.favicon_url,
    'banner_url', s.banner_url,
    'theme_mode', s.theme_mode,
    'layout_variant', s.layout_variant,
    'typography', s.typography,
    'founder_contact_phone', s.founder_contact_phone,
    'founder_contact_email', s.founder_contact_email,
    'footer_tagline', s.footer_tagline,
    'footer_delivery_hours', s.footer_delivery_hours
  )
  FROM public.site_settings AS s
  WHERE s.id = 'global'
  LIMIT 1;
$$;

COMMENT ON FUNCTION public.get_public_site_settings() IS
  'Returns only the explicitly allowlisted settings displayed publicly; direct table access is not public.';

REVOKE ALL ON FUNCTION public.get_public_site_settings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_site_settings() TO anon, authenticated, service_role;

DROP POLICY IF EXISTS site_settings_public_read ON public.site_settings;
REVOKE SELECT ON public.site_settings FROM anon;

DROP POLICY IF EXISTS menu_categories_public_read ON public.menu_categories;
CREATE POLICY menu_categories_public_read
ON public.menu_categories
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.restaurants AS r
    WHERE r.id = menu_categories.restaurant_id
      AND r.is_active = true
  )
);

CREATE POLICY menu_categories_vendor_select_own
ON public.menu_categories
FOR SELECT
TO authenticated
USING (public.is_vendor_of(auth.uid(), restaurant_id));