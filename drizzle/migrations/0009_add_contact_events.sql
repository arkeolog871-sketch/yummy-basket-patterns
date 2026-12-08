CREATE TABLE IF NOT EXISTS public.contact_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('whatsapp_order', 'call', 'whatsapp_chat')),
  source text NOT NULL CHECK (source IN ('checkout', 'business_page', 'order_page', 'ad_page', 'confirmation')),
  items jsonb,
  item_count integer CHECK (item_count IS NULL OR item_count BETWEEN 0 AND 1000),
  items_total numeric(12,2) CHECK (items_total IS NULL OR items_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.contact_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.contact_events TO service_role;
CREATE INDEX IF NOT EXISTS contact_events_restaurant_created_idx ON public.contact_events (restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS contact_events_kind_created_idx ON public.contact_events (kind, created_at DESC);
ALTER TABLE public.contact_events ENABLE ROW LEVEL SECURITY;
