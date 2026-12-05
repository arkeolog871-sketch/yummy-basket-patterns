-- Reklam tıklama seçenekleri: "İşletmeye git" (listeden seçilen işletme) ve
-- "Reklam sayfası" (/reklam/<id>: görsel, başlık, açıklama, düğmeler).
--
-- Geriye uyum: get_active_banners() imzası değişmez. Yeni iki tür dışarıya
-- 'internal_route' + hazır yol olarak verilir; eski istemciler (ve
-- parsePublicBanner'ın bilinmeyen türü internal_route sayması) aynen çalışır.
-- İşletme yolu her çağrıda güncel slug'dan üretilir: slug değişse ya da
-- işletme gizlense reklam kırık bağlantıya gitmez (gizliyse ana sayfaya).
--
-- IF NOT EXISTS / OR REPLACE: tekrar çalıştırmak güvenli.

ALTER TYPE public.advertisement_action_type ADD VALUE IF NOT EXISTS 'business';
ALTER TYPE public.advertisement_action_type ADD VALUE IF NOT EXISTS 'ad_page';

ALTER TABLE public.advertisements
  ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.restaurants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS page_title text NOT NULL DEFAULT ''
    CHECK (char_length(page_title) <= 120),
  ADD COLUMN IF NOT EXISTS page_body text NOT NULL DEFAULT ''
    CHECK (char_length(page_body) <= 2000),
  ADD COLUMN IF NOT EXISTS page_phone text NOT NULL DEFAULT ''
    CHECK (char_length(page_phone) <= 30),
  ADD COLUMN IF NOT EXISTS page_whatsapp text NOT NULL DEFAULT ''
    CHECK (char_length(page_whatsapp) <= 30),
  ADD COLUMN IF NOT EXISTS page_website text NOT NULL DEFAULT ''
    CHECK (char_length(page_website) <= 500);

CREATE INDEX IF NOT EXISTS advertisements_business_idx
  ON public.advertisements (business_id)
  WHERE business_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_active_banners()
RETURNS TABLE (
  id uuid,
  title text,
  image_url text,
  action_type public.advertisement_action_type,
  action_value text,
  display_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    a.title,
    a.image_url,
    CASE
      WHEN a.action_type::text IN ('business', 'ad_page')
        THEN 'internal_route'::public.advertisement_action_type
      ELSE a.action_type
    END,
    CASE a.action_type::text
      WHEN 'business' THEN
        CASE WHEN r.is_active IS TRUE THEN '/restoran/' || r.slug ELSE '/' END
      WHEN 'ad_page' THEN '/reklam/' || a.id::text
      ELSE a.action_value
    END,
    a.display_order
  FROM public.advertisements a
  LEFT JOIN public.restaurants r ON r.id = a.business_id
  WHERE a.is_active = true
    AND a.start_date <= now()
    AND a.end_date > now()
  ORDER BY a.display_order ASC, a.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_active_banners() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_banners() TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
