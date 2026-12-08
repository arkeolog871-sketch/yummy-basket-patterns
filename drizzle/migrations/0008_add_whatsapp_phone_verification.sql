ALTER TABLE public.site_settings ADD COLUMN IF NOT EXISTS phone_verification_required boolean NOT NULL DEFAULT false;
ALTER TABLE public.restaurants ADD COLUMN IF NOT EXISTS phone_verified_number text;
ALTER TABLE public.restaurants ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;

CREATE TABLE IF NOT EXISTS public.verified_phones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL CHECK (phone ~ '^905[0-9]{9}$'),
  user_id uuid,
  method text NOT NULL CHECK (method IN ('whatsapp', 'manual')),
  verified_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.verified_phones FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.verified_phones TO service_role;
CREATE UNIQUE INDEX IF NOT EXISTS verified_phones_phone_user_key ON public.verified_phones (phone, user_id) NULLS NOT DISTINCT;
CREATE INDEX IF NOT EXISTS verified_phones_user_idx ON public.verified_phones (user_id);
ALTER TABLE public.verified_phones ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.phone_verification_codes (
  phone text PRIMARY KEY CHECK (phone ~ '^905[0-9]{9}$'),
  user_id uuid,
  code_hash text,
  expires_at timestamptz,
  last_sent_at timestamptz,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  sends_in_window integer NOT NULL DEFAULT 0,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.phone_verification_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.phone_verification_codes TO service_role;
CREATE INDEX IF NOT EXISTS phone_verification_codes_user_idx ON public.phone_verification_codes (user_id, last_sent_at);
ALTER TABLE public.phone_verification_codes ENABLE ROW LEVEL SECURITY;