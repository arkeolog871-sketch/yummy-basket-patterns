ALTER TABLE public.menu_items ADD COLUMN IF NOT EXISTS sizes jsonb;
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS size_label text;

COMMENT ON COLUMN public.menu_items.sizes IS 'Beden başına stok: [{"label":"M","stock":3}]. NULL = bedensiz ürün. stock_quantity bedenlerin toplamına eşitlenir.';

CREATE OR REPLACE FUNCTION public.menu_items_normalize_sizes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
DECLARE
  v_el jsonb;
  v_label text;
  v_stock numeric;
  v_seen text[] := ARRAY[]::text[];
  v_total bigint := 0;
BEGIN
  IF NEW.sizes IS NULL OR jsonb_typeof(NEW.sizes) = 'null' THEN
    NEW.sizes := NULL;
    RETURN NEW;
  END IF;
  IF jsonb_typeof(NEW.sizes) <> 'array' THEN
    RAISE EXCEPTION 'Beden listesi geçersiz.';
  END IF;
  IF jsonb_array_length(NEW.sizes) = 0 THEN
    NEW.sizes := NULL;
    RETURN NEW;
  END IF;
  IF jsonb_array_length(NEW.sizes) > 30 THEN
    RAISE EXCEPTION 'Bir üründe en fazla 30 beden olabilir.';
  END IF;

  FOR v_el IN SELECT * FROM jsonb_array_elements(NEW.sizes)
  LOOP
    IF jsonb_typeof(v_el) <> 'object'
       OR jsonb_typeof(v_el->'label') IS DISTINCT FROM 'string'
       OR jsonb_typeof(v_el->'stock') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Beden listesi geçersiz.';
    END IF;
    v_label := v_el->>'label';
    v_stock := (v_el->>'stock')::numeric;
    IF v_label <> btrim(v_label) OR char_length(v_label) < 1 OR char_length(v_label) > 20 THEN
      RAISE EXCEPTION 'Beden adı 1-20 karakter olmalı.';
    END IF;
    IF v_stock < 0 OR v_stock > 1000000 OR v_stock <> trunc(v_stock) THEN
      RAISE EXCEPTION 'Beden stoğu geçersiz.';
    END IF;
    IF v_label = ANY (v_seen) THEN
      RAISE EXCEPTION 'Aynı beden iki kez eklenemez: %', v_label;
    END IF;
    v_seen := v_seen || v_label;
    v_total := v_total + v_stock::bigint;
  END LOOP;

  NEW.stock_quantity := LEAST(v_total, 2000000000)::integer;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS menu_items_normalize_sizes ON public.menu_items;
CREATE TRIGGER menu_items_normalize_sizes
BEFORE INSERT OR UPDATE ON public.menu_items
FOR EACH ROW EXECUTE FUNCTION public.menu_items_normalize_sizes();

CREATE OR REPLACE FUNCTION public.adjust_menu_item_size_stock(p_id uuid, p_label text, p_delta integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.menu_items
  SET sizes = (
        SELECT jsonb_agg(
          CASE WHEN t.e->>'label' = p_label
            THEN jsonb_set(t.e, '{stock}', to_jsonb((t.e->>'stock')::integer + p_delta))
            ELSE t.e END
          ORDER BY t.ord)
        FROM jsonb_array_elements(sizes) WITH ORDINALITY AS t(e, ord)
      ),
      updated_at = now()
  WHERE id = p_id
    AND sizes IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(sizes) AS s(e)
      WHERE s.e->>'label' = p_label AND (s.e->>'stock')::integer + p_delta >= 0
    );
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$fn$;

REVOKE ALL ON FUNCTION public.adjust_menu_item_size_stock(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_menu_item_size_stock(uuid, text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.place_customer_order(p_user_id uuid, p_restaurant_id uuid, p_items jsonb, p_recipient_name text, p_phone text, p_city text, p_district text, p_street text, p_directions text, p_note text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_restaurant public.restaurants%ROWTYPE;
  v_item jsonb;
  v_menu public.menu_items%ROWTYPE;
  v_qty integer;
  v_subtotal numeric(10,2) := 0;
  v_delivery numeric(10,2);
  v_total numeric(10,2);
  v_order_id uuid;
  v_existing public.orders%ROWTYPE;
  v_merged jsonb;
  v_totals jsonb;
  v_id text;
  v_key text;
  v_size text;
  v_size_stock integer;
  v_idem text;
  v_now_min integer;
  v_open_min integer;
  v_close_min integer;
  v_open_ok boolean;
  v_updated integer;
  v_item_name text;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz sipariş isteği.');
  END IF;

  IF p_user_id IS NULL OR p_restaurant_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sipariş oluşturulamadı.');
  END IF;

  v_idem := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');

  IF v_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtext('place_customer_order:' || p_user_id::text),
      hashtext(v_idem)
    );

    SELECT * INTO v_existing
    FROM public.orders
    WHERE user_id = p_user_id AND idempotency_key = v_idem;
    IF FOUND THEN
      RETURN jsonb_build_object('ok', true, 'id', v_existing.id, 'total', v_existing.total);
    END IF;
  END IF;

  SELECT * INTO v_restaurant
  FROM public.restaurants
  WHERE id = p_restaurant_id
  FOR SHARE;
  IF NOT FOUND OR v_restaurant.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Restoran şu anda sipariş almıyor.');
  END IF;

  IF v_restaurant.onsite_only IS TRUE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu işletme sipariş almıyor, yalnızca yerinde hizmet veriyor.');
  END IF;

  IF v_restaurant.is_open_manual IS FALSE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'İşletme siparişleri geçici olarak durdurdu.');
  END IF;

  IF v_restaurant.opens_at IS NULL
     OR v_restaurant.closes_at IS NULL
     OR v_restaurant.opens_at IS NOT DISTINCT FROM v_restaurant.closes_at THEN
    v_open_ok := true;
  ELSE
    v_now_min := (
      EXTRACT(HOUR FROM (timezone('Europe/Istanbul', now()))::time) * 60
      + EXTRACT(MINUTE FROM (timezone('Europe/Istanbul', now()))::time)
    )::integer;
    v_open_min := (
      EXTRACT(HOUR FROM v_restaurant.opens_at) * 60
      + EXTRACT(MINUTE FROM v_restaurant.opens_at)
    )::integer;
    v_close_min := (
      EXTRACT(HOUR FROM v_restaurant.closes_at) * 60
      + EXTRACT(MINUTE FROM v_restaurant.closes_at)
    )::integer;
    IF v_close_min > v_open_min THEN
      v_open_ok := (v_now_min >= v_open_min AND v_now_min < v_close_min);
    ELSE
      v_open_ok := (v_now_min >= v_open_min OR v_now_min < v_close_min);
    END IF;
  END IF;

  IF NOT v_open_ok THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error',
      'Şu an kapalı. Çalışma saatleri: '
        || to_char(v_restaurant.opens_at, 'HH24:MI')
        || ' - '
        || to_char(v_restaurant.closes_at, 'HH24:MI')
        || '.'
    );
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) < 1
     OR jsonb_array_length(p_items) > 40 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sepetteki ürünlerden biri artık geçerli değil.');
  END IF;

  -- Aynı ürünün farklı bedenleri ayrı kalemdir: anahtar "ürün|beden".
  v_merged := '{}'::jsonb;
  v_totals := '{}'::jsonb;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_id := v_item->>'menu_item_id';
    BEGIN
      v_qty := COALESCE((v_item->>'quantity')::integer, 0);
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sepetteki ürünlerden biri artık geçerli değil.');
    END;
    IF v_id IS NULL OR v_qty < 1 OR v_qty > 20 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Sepetteki ürünlerden biri artık geçerli değil.');
    END IF;
    BEGIN
      v_id := (v_id::uuid)::text;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sepetteki ürünlerden biri artık geçerli değil.');
    END;
    v_size := NULLIF(btrim(COALESCE(v_item->>'size', '')), '');
    IF v_size IS NOT NULL AND char_length(v_size) > 20 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Sepetteki ürünlerden biri artık geçerli değil.');
    END IF;
    v_key := v_id || '|' || COALESCE(v_size, '');
    v_merged := jsonb_set(
      v_merged,
      ARRAY[v_key],
      to_jsonb(COALESCE((v_merged->>v_key)::integer, 0) + v_qty)
    );
    v_totals := jsonb_set(
      v_totals,
      ARRAY[v_id],
      to_jsonb(COALESCE((v_totals->>v_id)::integer, 0) + v_qty)
    );
  END LOOP;

  FOR v_id, v_qty IN SELECT key, value::integer FROM jsonb_each_text(v_totals)
  LOOP
    IF v_qty > 20 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Bir üründen en fazla 20 adet sipariş edilebilir.');
    END IF;
  END LOOP;

  FOR v_key, v_qty IN SELECT key, value::integer FROM jsonb_each_text(v_merged)
  LOOP
    v_id := left(v_key, 36);
    v_size := NULLIF(substr(v_key, 38), '');

    SELECT * INTO v_menu
    FROM public.menu_items
    WHERE id = v_id::uuid
    FOR UPDATE;

    IF NOT FOUND
       OR v_menu.restaurant_id IS DISTINCT FROM p_restaurant_id
       OR v_menu.is_available IS NOT TRUE THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Sepetteki ürünlerden biri artık geçerli değil.');
    END IF;

    IF v_menu.sizes IS NOT NULL THEN
      IF v_size IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', v_menu.name || ' için beden seçin.');
      END IF;
      SELECT (s.e->>'stock')::integer INTO v_size_stock
      FROM jsonb_array_elements(v_menu.sizes) AS s(e)
      WHERE s.e->>'label' = v_size;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', v_menu.name || ' için seçilen beden artık satışta değil.');
      END IF;
      IF v_size_stock < v_qty THEN
        RETURN jsonb_build_object('ok', false, 'error', v_menu.name || ' (' || v_size || ') için yeterli stok yok.');
      END IF;
    ELSE
      IF v_size IS NOT NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sepetteki ürünlerden biri artık geçerli değil.');
      END IF;
      IF v_menu.stock_quantity < v_qty THEN
        RETURN jsonb_build_object('ok', false, 'error', v_menu.name || ' için yeterli stok yok.');
      END IF;
    END IF;

    v_subtotal := v_subtotal + (v_menu.price * v_qty);
  END LOOP;

  IF v_subtotal < v_restaurant.min_order THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Minimum sepet tutarına ulaşılmadı.');
  END IF;

  v_delivery := v_restaurant.delivery_fee;
  v_total := ROUND((v_subtotal + v_delivery)::numeric, 2);

  FOR v_key, v_qty IN SELECT key, value::integer FROM jsonb_each_text(v_merged)
  LOOP
    v_id := left(v_key, 36);
    v_size := NULLIF(substr(v_key, 38), '');

    IF v_size IS NULL THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity - v_qty,
          updated_at = now()
      WHERE id = v_id::uuid
        AND restaurant_id = p_restaurant_id
        AND stock_quantity >= v_qty;
    ELSE
      UPDATE public.menu_items
      SET sizes = (
            SELECT jsonb_agg(
              CASE WHEN t.e->>'label' = v_size
                THEN jsonb_set(t.e, '{stock}', to_jsonb((t.e->>'stock')::integer - v_qty))
                ELSE t.e END
              ORDER BY t.ord)
            FROM jsonb_array_elements(sizes) WITH ORDINALITY AS t(e, ord)
          ),
          updated_at = now()
      WHERE id = v_id::uuid
        AND restaurant_id = p_restaurant_id
        AND sizes IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(sizes) AS s(e)
          WHERE s.e->>'label' = v_size AND (s.e->>'stock')::integer >= v_qty
        );
    END IF;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> 1 THEN
      SELECT name INTO v_item_name FROM public.menu_items WHERE id = v_id::uuid;
      RAISE EXCEPTION '% için yeterli stok yok.', COALESCE(v_item_name, 'Ürün');
    END IF;
  END LOOP;

  INSERT INTO public.orders (
    user_id, restaurant_id, recipient_name, phone, city, district, street,
    directions, note, subtotal, delivery_fee, total, status, payment_status,
    payment_method, idempotency_key
  ) VALUES (
    p_user_id, p_restaurant_id, p_recipient_name, p_phone, p_city, p_district, p_street,
    p_directions, p_note, ROUND(v_subtotal::numeric, 2), v_delivery, v_total,
    'confirmed', 'unpaid', 'cash_on_delivery', v_idem
  )
  RETURNING id INTO v_order_id;

  FOR v_key, v_qty IN SELECT key, value::integer FROM jsonb_each_text(v_merged)
  LOOP
    v_id := left(v_key, 36);
    v_size := NULLIF(substr(v_key, 38), '');
    SELECT * INTO v_menu FROM public.menu_items WHERE id = v_id::uuid;
    INSERT INTO public.order_items (order_id, menu_item_id, name, unit_price, quantity, size_label)
    VALUES (
      v_order_id,
      v_menu.id,
      CASE WHEN v_size IS NULL THEN v_menu.name ELSE v_menu.name || ' (' || v_size || ')' END,
      v_menu.price,
      v_qty,
      v_size
    );
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'id', v_order_id, 'total', v_total);
EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_existing
    FROM public.orders
    WHERE user_id = p_user_id AND idempotency_key = v_idem;
    IF FOUND THEN
      RETURN jsonb_build_object('ok', true, 'id', v_existing.id, 'total', v_existing.total);
    END IF;
    RAISE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_customer_order(p_order_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item RECORD;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz istek.');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sipariş bulunamadı.');
  END IF;
  IF v_order.status <> 'confirmed' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu sipariş artık iptal edilemez.');
  END IF;
  IF v_order.created_at < now() - interval '4 minutes' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'İptal süresi (4 dakika) doldu.');
  END IF;

  UPDATE public.orders SET status = 'cancelled', updated_at = now() WHERE id = p_order_id;

  FOR v_item IN SELECT menu_item_id, quantity, size_label FROM public.order_items WHERE order_id = p_order_id LOOP
    IF v_item.size_label IS NOT NULL THEN
      -- Stok alındığı bedene döner; beden üründen kaldırıldıysa atlanır.
      PERFORM public.adjust_menu_item_size_stock(v_item.menu_item_id, v_item.size_label, v_item.quantity);
    ELSE
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_item.quantity, updated_at = now()
      WHERE id = v_item.menu_item_id AND stock_quantity IS NOT NULL;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true);
END;
$function$;