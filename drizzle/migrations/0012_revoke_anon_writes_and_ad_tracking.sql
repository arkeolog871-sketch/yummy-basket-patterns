-- Anonim (oturumsuz) rolün yazma izinlerini kaldır. Bu tabloların hiçbirinde
-- anon/public için yazma politikası yok, yani RLS zaten engelliyordu; izni
-- kaldırmak savunmayı ikinci katmana taşır ve davranışı değiştirmez.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'assistant_messages','business_applications','business_documents','commission_rules',
    'communication_consents','complaint_events','complaints','compliance_settings',
    'content_reports','data_processors','legal_acceptances','legal_documents','notifications',
    'oauth_code_relay','order_fee_lines','page_manager_roles','payment_transactions',
    'platform_identity','product_catalog','product_imports','refund_requests',
    'restaurant_sync_tokens','security_incidents','fcm_tokens','push_subscriptions'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.%I FROM anon', t);
      EXECUTE format('REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.%I FROM authenticated', t);
    END IF;
  END LOOP;
END $$;

-- Reklam sayacı yalnız sunucudan (service role) çağrılır; tarayıcıdan doğrudan
-- çağrılıp sayaç şişirilemesin. expire_stale_advertisements ve
-- get_active_banners herkese açık banner uç noktası anon istemciyle
-- kullandığı için yerinde kalır.
DO $$
BEGIN
  IF to_regprocedure('public.track_advertisement(uuid, text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.track_advertisement(uuid, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.track_advertisement(uuid, text) TO service_role;
  END IF;
END $$;
