-- Ana sayfadaki "Öne çıkanlar" şeridi: hangi işletmenin orada görüneceğini
-- kurucu panelden elle seçer (İşletme > Bilgiler > "Öne çıkar").
--
-- Yazma: yalnız kurucu, saveBusiness (service role) üzerinden. authenticated
-- rolünün restaurants üzerinde yalnız is_open_manual, min_order, logo_url,
-- cover_image_url sütunlarına UPDATE izni var; işletme kendini öne çıkaramaz.
-- Mevcut kayıtlar değişmez: varsayılan false.

ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false;

-- restaurants sütun bazlı okunuyor: yeni sütun vitrine açık olmalı, yoksa
-- işletme listesi sorgusu "permission denied" ile düşer.
GRANT SELECT (is_featured) ON public.restaurants TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
