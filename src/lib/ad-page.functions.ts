import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { runServerFn } from "./public-error";
import { adPageTitle, type AdPageBusiness, type AdPageData } from "./ad-page";

const BUSINESS_COLUMNS =
  "id, name, slug, category, cover_image_url, logo_url, address, district, city, latitude, longitude, maps_url, mobile_service, opens_at, closes_at, is_open_manual, is_active";

/**
 * Herkese açık reklam sayfası verisi (/reklam/<id>). Yalnız "Reklam sayfası"
 * türündeki, yayında ve tarih aralığı içindeki reklam döner; aksi halde null
 * (sayfa "artık yayında değil" der). Reklamveren adı/telefonu ve istatistikler
 * dışarı verilmez. advertisements tablosu anonim okumaya kapalı olduğundan
 * service role ile, yalnız bu alanlar okunur.
 */
export const getAdPage = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }): Promise<AdPageData | null> =>
    runServerFn(async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const now = new Date().toISOString();
      const { data: ad, error } = await supabaseAdmin
        .from("advertisements")
        .select(
          "id, title, client_name, image_url, end_date, business_id, page_title, page_body, page_phone, page_whatsapp, page_website",
        )
        .eq("id", data.id)
        .eq("action_type", "ad_page")
        .eq("is_active", true)
        .lte("start_date", now)
        .gt("end_date", now)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!ad) return null;

      let business: AdPageBusiness | null = null;
      if (ad.business_id) {
        const { data: row } = await supabaseAdmin
          .from("restaurants")
          .select(BUSINESS_COLUMNS)
          .eq("id", ad.business_id)
          .maybeSingle();
        // Gizlenen işletmeye bağlantı verilmez; reklam yine görünür.
        if (row && row.is_active) {
          const { is_active: _active, ...rest } = row;
          business = rest;
        }
      }

      return {
        id: ad.id,
        title: adPageTitle(ad),
        body: ad.page_body,
        image_url: ad.image_url,
        end_date: ad.end_date,
        phone: ad.page_phone,
        whatsapp: ad.page_whatsapp,
        website: ad.page_website,
        business,
      };
    }),
  );
