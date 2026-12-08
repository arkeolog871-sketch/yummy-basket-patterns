DROP POLICY IF EXISTS menu_items_public_read ON public.menu_items;
CREATE POLICY menu_items_public_read ON public.menu_items
FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.restaurants AS r
  WHERE r.id = menu_items.restaurant_id AND r.is_active = true
));
CREATE POLICY menu_items_vendor_select_own ON public.menu_items
FOR SELECT TO authenticated
USING (public.is_vendor_of(auth.uid(), restaurant_id));

DROP POLICY IF EXISTS business_media_public_read ON public.business_media;
CREATE POLICY business_media_public_read ON public.business_media
FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.restaurants AS r
  WHERE r.id = business_media.restaurant_id AND r.is_active = true
));

CREATE OR REPLACE FUNCTION public.set_review_verified_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  NEW.verified_order_id := NULL;
  IF NOT public.is_vendor_of(NEW.user_id, NEW.restaurant_id) THEN
    SELECT o.id INTO NEW.verified_order_id
    FROM public.orders AS o
    WHERE o.user_id = NEW.user_id
      AND o.restaurant_id = NEW.restaurant_id
      AND o.status = 'delivered'
    ORDER BY o.created_at DESC LIMIT 1;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.set_review_verified_order() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_review_verified_order() TO service_role;