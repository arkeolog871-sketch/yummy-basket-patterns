-- YAŞANDI: kurucu panelinde bir kullanıcı silinirken "Database error deleting
-- user" hatası alınıyordu. İki ayrı kusur bulundu:
--
-- 1) audit_logs.actor_id, auth.users'a "ON DELETE SET NULL" ile bağlıydı
--    AMA audit_logs tablosu değiştirilemez (prevent_mutation tetikleyicisi
--    her UPDATE/DELETE'i reddediyor). Kullanıcı silinince Postgres'in
--    otomatik "actor_id'yi NULL yap" güncellemesi bu tetikleyiciye takılıp
--    tüm silme işlemini geri alıyordu — daha önce herhangi bir yönetim
--    işlemi yapmış (ör. sayfa yöneticisi) bir hesap asla silinemiyordu.
--    actor_email zaten kalıcı bir yedek olduğu için (bkz. ilk tablo
--    tanımı) actor_id'nin FK'si tamamen kaldırılıyor: sütun kalıyor,
--    değeri de artık silme sırasında asla değişmiyor (tarihsel kayıt
--    daha doğru kalıyor).
--
-- 2) account_deletion_requests.reviewed_by, auth.users'a FK ile bağlıydı
--    ama hiç "ON DELETE" davranışı belirtilmemişti (varsayılan: NO ACTION
--    = engeller). Aynı sütunun kardeşleri (business_applications.reviewed_by,
--    page_manager_roles.granted_by) zaten ON DELETE SET NULL kullanıyor;
--    bu burada da aynı şekilde düzeltiliyor.

ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_id_fkey;

ALTER TABLE public.account_deletion_requests
  DROP CONSTRAINT IF EXISTS account_deletion_requests_reviewed_by_fkey;
ALTER TABLE public.account_deletion_requests
  ADD CONSTRAINT account_deletion_requests_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
