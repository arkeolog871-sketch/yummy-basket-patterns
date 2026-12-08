-- Run only in a disposable local database named security_fixture.
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF current_database() <> 'security_fixture' THEN
    RAISE EXCEPTION 'Refusing to run fixtures outside security_fixture';
  END IF;
END $$;
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
  SELECT nullif(current_setting('test.user_id', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
CREATE TABLE public.restaurants (id uuid PRIMARY KEY, is_active boolean NOT NULL);
CREATE TABLE public.vendor_assignments (user_id uuid, restaurant_id uuid);
CREATE FUNCTION public.is_vendor_of(_user_id uuid, _restaurant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM vendor_assignments WHERE user_id = _user_id AND restaurant_id = _restaurant_id)
$$;
CREATE TABLE public.menu_items (id integer, restaurant_id uuid);
CREATE TABLE public.business_media (id integer, restaurant_id uuid);
CREATE TABLE public.orders (id uuid, user_id uuid, restaurant_id uuid, status text, created_at timestamptz DEFAULT now());
CREATE TABLE public.reviews (id integer, user_id uuid, restaurant_id uuid, verified_order_id uuid);
GRANT SELECT ON public.restaurants, public.menu_items, public.business_media TO anon, authenticated;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_media ENABLE ROW LEVEL SECURITY;
CREATE POLICY menu_items_public_read ON public.menu_items FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY business_media_public_read ON public.business_media FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY business_media_vendor_manage ON public.business_media FOR ALL TO authenticated
  USING (public.is_vendor_of(auth.uid(), restaurant_id)) WITH CHECK (public.is_vendor_of(auth.uid(), restaurant_id));
INSERT INTO public.restaurants VALUES
 ('00000000-0000-4000-8000-000000000001',true), ('00000000-0000-4000-8000-000000000002',false);
INSERT INTO public.menu_items VALUES (1,'00000000-0000-4000-8000-000000000001'),(2,'00000000-0000-4000-8000-000000000002');
INSERT INTO public.business_media SELECT * FROM public.menu_items;
INSERT INTO public.vendor_assignments VALUES
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002');
INSERT INTO public.orders VALUES
 ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002','delivered',now()),
 ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000002','delivered',now()),
 ('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000008','00000000-0000-4000-8000-000000000002','pending',now());
INSERT INTO public.reviews VALUES (0,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000004');
\ir ../../drizzle/migrations/0007_scope_public_catalog_and_verified_reviews.sql
CREATE TRIGGER review_verification BEFORE INSERT OR UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_review_verified_order();
SET LOCAL ROLE anon;
DO $$ BEGIN
  IF (SELECT array_agg(id ORDER BY id) FROM public.menu_items) IS DISTINCT FROM ARRAY[1] THEN
    RAISE EXCEPTION 'Anonymous users can read unpublished products';
  END IF;
END $$;
DO $$ BEGIN
  IF (SELECT array_agg(id ORDER BY id) FROM public.business_media) IS DISTINCT FROM ARRAY[1] THEN
    RAISE EXCEPTION 'Anonymous users can read unpublished gallery records';
  END IF;
END $$;
RESET ROLE;
SELECT set_config('test.user_id','00000000-0000-4000-8000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF (SELECT array_agg(id ORDER BY id) FROM public.menu_items) IS DISTINCT FROM ARRAY[1,2] THEN
    RAISE EXCEPTION 'Vendor cannot read own unpublished products';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.business_media) IS DISTINCT FROM ARRAY[1,2] THEN
    RAISE EXCEPTION 'Vendor cannot read own unpublished gallery';
  END IF;
END $$;
RESET ROLE;
INSERT INTO public.reviews VALUES
 (1,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000004'),
 (2,'00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000002',NULL),
 (3,'00000000-0000-4000-8000-000000000008','00000000-0000-4000-8000-000000000002',NULL);
DO $$ BEGIN
  IF (SELECT verified_order_id FROM public.reviews WHERE id=1) IS NOT NULL THEN
    RAISE EXCEPTION 'Vendor self-order received a verified badge';
  END IF;
END $$;
DO $$ BEGIN
  IF (SELECT verified_order_id FROM public.reviews WHERE id=2) IS DISTINCT FROM '00000000-0000-4000-8000-000000000005'::uuid THEN
    RAISE EXCEPTION 'Delivered customer order lost its verified badge';
  END IF;
END $$;
DO $$ BEGIN
  IF (SELECT verified_order_id FROM public.reviews WHERE id=3) IS NOT NULL THEN
    RAISE EXCEPTION 'Pending order received a verified badge';
  END IF;
END $$;
DO $$ BEGIN
  IF (SELECT verified_order_id FROM public.reviews WHERE id=0) IS DISTINCT FROM '00000000-0000-4000-8000-000000000004'::uuid THEN
    RAISE EXCEPTION 'Migration changed a settled review';
  END IF;
END $$;
ROLLBACK;
\echo 'PASS: 8 catalog access and review verification assertions'