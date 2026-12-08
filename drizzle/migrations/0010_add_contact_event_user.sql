ALTER TABLE public.contact_events ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE INDEX IF NOT EXISTS contact_events_user_created_idx ON public.contact_events (user_id, created_at DESC);
