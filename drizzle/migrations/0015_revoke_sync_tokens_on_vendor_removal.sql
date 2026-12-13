CREATE OR REPLACE FUNCTION public.revoke_sync_tokens_on_vendor_removal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.restaurant_sync_tokens
     SET revoked_at = now()
   WHERE restaurant_id = OLD.restaurant_id
     AND revoked_at IS NULL;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_sync_tokens_on_vendor_removal() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS vendor_assignments_revoke_sync_tokens ON public.vendor_assignments;
CREATE TRIGGER vendor_assignments_revoke_sync_tokens
AFTER DELETE ON public.vendor_assignments
FOR EACH ROW EXECUTE FUNCTION public.revoke_sync_tokens_on_vendor_removal();

UPDATE public.restaurant_sync_tokens t
   SET revoked_at = now()
 WHERE t.revoked_at IS NULL
   AND (
     t.created_by IS NULL
     OR NOT (
       EXISTS (SELECT 1 FROM public.vendor_assignments v WHERE v.user_id = t.created_by AND v.restaurant_id = t.restaurant_id)
       OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = t.created_by AND r.role = 'founder')
       OR EXISTS (SELECT 1 FROM public.page_manager_roles p WHERE p.user_id = t.created_by AND p.is_active)
     )
   );