CREATE INDEX IF NOT EXISTS menu_items_image_url_hash_idx ON public.menu_items USING hash (image_url);
CREATE INDEX IF NOT EXISTS product_catalog_image_url_hash_idx ON public.product_catalog USING hash (image_url);
CREATE INDEX IF NOT EXISTS business_media_url_hash_idx ON public.business_media USING hash (url);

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
    OR EXISTS (SELECT 1 FROM public.business_applications b, target t WHERE b.cover_image_url = t.url)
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

REVOKE ALL ON FUNCTION public.media_object_servable(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.media_object_servable(text, text) TO service_role;