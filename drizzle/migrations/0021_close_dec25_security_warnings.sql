-- 1) Başvuru: inceleme alanları başvuran tarafından doldurulamaz
DROP POLICY IF EXISTS "Applicants create own applications" ON public.business_applications;
CREATE POLICY "Applicants create own applications" ON public.business_applications
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = applicant_user_id
    AND status = 'pending'
    AND reviewed_at IS NULL
    AND reviewed_by IS NULL
    AND founder_note IS NULL
  );

-- 2) Hesap silme talebi: inceleme ve sonuç alanları talep sahibi tarafından doldurulamaz
DROP POLICY IF EXISTS "Users can insert own deletion request" ON public.account_deletion_requests;
CREATE POLICY "Users can insert own deletion request" ON public.account_deletion_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND founder_note IS NULL
    AND completed_at IS NULL
    AND retention_basis IS NULL
    AND anonymized_fields IS NULL
    AND retained_fields IS NULL
  );

-- 3) Şikâyet olayı: rol, yazanın şikâyetteki gerçek rolüne bağlı
DROP POLICY IF EXISTS "ce insert party" ON public.complaint_events;
CREATE POLICY "ce insert party" ON public.complaint_events
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = auth.uid()
    AND new_status IS NULL
    AND EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_events.complaint_id
        AND (
          (c.user_id = auth.uid() AND complaint_events.actor_role = 'customer')
          OR (
            c.restaurant_id IS NOT NULL
            AND public.is_vendor_of(auth.uid(), c.restaurant_id)
            AND complaint_events.actor_role = 'seller'
          )
        )
    )
  );

-- 4) Pasif kategori ve bölgeler herkese açık okunmaz (yetkililer kendi kurallarıyla görür)
DROP POLICY IF EXISTS app_categories_public_read ON public.app_categories;
CREATE POLICY app_categories_public_read ON public.app_categories
  FOR SELECT TO anon, authenticated USING (is_active = true);

DROP POLICY IF EXISTS service_areas_public_read ON public.service_areas;
CREATE POLICY service_areas_public_read ON public.service_areas
  FOR SELECT TO anon, authenticated USING (is_active = true);

-- 5) Satışa kapalı ürün herkese açık okunmaz (işletme ve yetkililer kendi kurallarıyla görür)
DROP POLICY IF EXISTS menu_items_public_read ON public.menu_items;
CREATE POLICY menu_items_public_read ON public.menu_items
  FOR SELECT TO anon, authenticated
  USING (
    is_available = true
    AND EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.id = menu_items.restaurant_id AND r.is_active = true
    )
  );

-- 6) Belge: yalnız işletmenin kendi klasörü, inceleme alanları boş
DROP POLICY IF EXISTS "bd vendor insert" ON public.business_documents;
CREATE POLICY "bd vendor insert" ON public.business_documents
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_vendor_of(auth.uid(), restaurant_id)
    AND status = 'submitted'
    AND review_note IS NULL
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND storage_path IS NOT NULL
    AND starts_with(storage_path, restaurant_id::text || '/')
    AND position('..' in storage_path) = 0
  );

-- 7) Ürün yalnız kendi işletmesinin kategorisine bağlanır
CREATE OR REPLACE FUNCTION public.menu_items_enforce_category_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.category_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.category_id IS NOT DISTINCT FROM OLD.category_id
     AND NEW.restaurant_id = OLD.restaurant_id THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.menu_categories c
    WHERE c.id = NEW.category_id AND c.restaurant_id = NEW.restaurant_id
  ) THEN
    RAISE EXCEPTION 'Kategori bu işletmeye ait değil.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.menu_items_enforce_category_owner() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS menu_items_category_owner ON public.menu_items;
CREATE TRIGGER menu_items_category_owner
  BEFORE INSERT OR UPDATE OF category_id, restaurant_id ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.menu_items_enforce_category_owner();

CREATE OR REPLACE FUNCTION public.menu_categories_lock_restaurant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id THEN
    RAISE EXCEPTION 'Kategori başka bir işletmeye taşınamaz.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.menu_categories_lock_restaurant() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS menu_categories_restaurant_locked ON public.menu_categories;
CREATE TRIGGER menu_categories_restaurant_locked
  BEFORE UPDATE OF restaurant_id ON public.menu_categories
  FOR EACH ROW EXECUTE FUNCTION public.menu_categories_lock_restaurant();

-- 8) Sonuçlanmış kayıtlar yeniden açılamaz
CREATE OR REPLACE FUNCTION public.enforce_final_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.status = ANY (TG_ARGV::text[]) AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Sonuçlanmış kayıt yeniden açılamaz.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_final_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS complaints_final_status ON public.complaints;
CREATE TRIGGER complaints_final_status
  BEFORE UPDATE ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION public.enforce_final_status('RESOLVED', 'REJECTED', 'REFUNDED');

CREATE OR REPLACE FUNCTION public.refund_requests_lock_decision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.status IN ('approved', 'partially_approved', 'rejected')
     AND (
       NEW.status IS DISTINCT FROM OLD.status
       OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
       OR NEW.decided_by IS DISTINCT FROM OLD.decided_by
       OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
       OR NEW.requested_amount IS DISTINCT FROM OLD.requested_amount
     ) THEN
    RAISE EXCEPTION 'Karara bağlanmış iade talebi değiştirilemez.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.refund_requests_lock_decision() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS refund_requests_decision_locked ON public.refund_requests;
CREATE TRIGGER refund_requests_decision_locked
  BEFORE UPDATE ON public.refund_requests
  FOR EACH ROW EXECUTE FUNCTION public.refund_requests_lock_decision();

CREATE OR REPLACE FUNCTION public.security_incidents_lock_closed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'closed'
     AND (NEW.status IS DISTINCT FROM 'closed' OR NEW.closed_at IS DISTINCT FROM OLD.closed_at) THEN
    RAISE EXCEPTION 'Kapatılmış olay yeniden açılamaz.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.security_incidents_lock_closed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS security_incidents_closed_locked ON public.security_incidents;
CREATE TRIGGER security_incidents_closed_locked
  BEFORE UPDATE ON public.security_incidents
  FOR EACH ROW EXECUTE FUNCTION public.security_incidents_lock_closed();