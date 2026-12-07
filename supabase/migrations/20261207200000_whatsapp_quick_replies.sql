-- WhatsApp gelen kutusu: hazır cevaplar (kurucu panelinden eklenir/düzenlenir).
-- Yalnız sunucu (service_role) okur/yazar; panel kurucu doğrulamasıyla
-- sunucu fonksiyonları üzerinden erişir. Tekrar çalıştırılabilir.

CREATE TABLE IF NOT EXISTS public.whatsapp_quick_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_quick_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.whatsapp_quick_replies FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.whatsapp_quick_replies TO service_role;

-- Başlangıç cevapları (tablo boşsa).
INSERT INTO public.whatsapp_quick_replies (title, body, position)
SELECT v.title, v.body, v.position
FROM (VALUES
  ('Merhaba', 'Merhaba, Silvan Cebimde''ye hoş geldiniz. Size nasıl yardımcı olabiliriz?', 1),
  ('Sipariş durumu', 'Siparişinizi kontrol ediyoruz, en kısa sürede bilgi vereceğiz. Sipariş durumunu uygulamadaki Siparişlerim bölümünden de takip edebilirsiniz.', 2),
  ('İşletme başvurusu', 'İşletmenizi eklemek için uygulamadaki İşletme başvurusu sayfasını doldurabilirsiniz: https://uygulamamcebimde.online/isletme-basvuru', 3),
  ('Teşekkürler', 'Bizi tercih ettiğiniz için teşekkür ederiz. Afiyet olsun!', 4)
) AS v(title, body, position)
WHERE NOT EXISTS (SELECT 1 FROM public.whatsapp_quick_replies);
