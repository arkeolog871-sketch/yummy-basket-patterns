ALTER TABLE public.business_applications ADD COLUMN IF NOT EXISTS legal_entity_type text;
ALTER TABLE public.business_applications ADD COLUMN IF NOT EXISTS legal_name text;
ALTER TABLE public.business_applications ADD COLUMN IF NOT EXISTS tax_office text;
ALTER TABLE public.business_applications ADD COLUMN IF NOT EXISTS tax_no text;
ALTER TABLE public.business_applications ADD COLUMN IF NOT EXISTS mersis_no text;
