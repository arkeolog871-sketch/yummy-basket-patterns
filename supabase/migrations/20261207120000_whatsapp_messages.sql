-- WhatsApp Cloud API: sipariş bildirimleri ve kurucu gelen kutusu.
--
-- - whatsapp_messages: gönderilen (şablon / cevap) ve gelen tüm mesajlar.
--   Yalnız sunucu (service_role) okur/yazar; panel kurucu doğrulamasıyla
--   sunucu fonksiyonları üzerinden erişir.
-- - (order_id, template_name) tekil: aynı sipariş için aynı şablon iki kez
--   gönderilmez (durum iki kez değiştirilse ya da istek tekrarlansa bile).
-- - orders.whatsapp_updates: müşteri ödeme sayfasında "durumu WhatsApp'tan
--   bildir" kutusunu işaretledi mi (Meta izin şartı).
-- - restaurants.whatsapp_order_alerts: işletme yeni siparişte WhatsApp mesajı
--   almayı kabul etti mi; mesaj contact_phone numarasına gider.
--
-- Tekrar çalıştırılabilir.

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  wa_id text NOT NULL,
  contact_name text,
  body text NOT NULL DEFAULT '',
  template_name text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  restaurant_id uuid REFERENCES public.restaurants(id) ON DELETE SET NULL,
  wa_message_id text,
  status text NOT NULL DEFAULT 'pending',
  error text,
  sent_by uuid,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_wa_message_id_key
  ON public.whatsapp_messages (wa_message_id)
  WHERE wa_message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_order_template_key
  ON public.whatsapp_messages (order_id, template_name)
  WHERE order_id IS NOT NULL AND template_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS whatsapp_messages_wa_id_created_idx
  ON public.whatsapp_messages (wa_id, created_at DESC);

CREATE INDEX IF NOT EXISTS whatsapp_messages_unread_idx
  ON public.whatsapp_messages (created_at DESC)
  WHERE direction = 'in' AND read_at IS NULL;

ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.whatsapp_messages FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.whatsapp_messages TO service_role;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS whatsapp_updates boolean NOT NULL DEFAULT false;

ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS whatsapp_order_alerts boolean NOT NULL DEFAULT false;
