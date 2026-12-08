import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";
import {
  CONTACT_EVENT_DEDUPE_MS,
  CONTACT_EVENT_KINDS,
  CONTACT_EVENT_SOURCES,
  CONTACT_REPORT_DAYS,
  type ContactEventRow,
} from "./contact-events";

const REPORT_ROW_LIMIT = 5000;

const trackSchema = z.object({
  restaurantId: z.string().uuid(),
  kind: z.enum(CONTACT_EVENT_KINDS),
  source: z.enum(CONTACT_EVENT_SOURCES),
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .max(50)
    .optional(),
});

/**
 * Bir yönlendirme dokunuşunu kaydeder. Herkese açık (işletme sayfasındaki
 * "Ara" girişsiz de kullanılır); hata vermez, kayıt alınamazsa sessizce geçer
 * — müşterinin WhatsApp'a veya aramaya geçişini hiçbir durumda bekletmemeli.
 *
 * Sayaç şişirilemesin diye aynı cihaz/IP aynı işletme için kısa sürede bir
 * kez sayılır ve saatlik genel sınır var. WhatsApp siparişinde ürün adı ve
 * fiyatı istemciden değil menüden alınır.
 */
export const trackContactEvent = createServerFn({ method: "POST" })
  .validator((input: unknown) => trackSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      const request = getRequest();
      const { allowRateLimited } = await import("./rate-limit.server");
      const hourly = await allowRateLimited("contact-event:ip", 60, 60 * 60_000, request);
      if (!hourly) return { ok: true as const };
      const counted = await allowRateLimited(
        `contact-event:${data.kind}:${data.restaurantId.toLowerCase()}`,
        1,
        CONTACT_EVENT_DEDUPE_MS[data.kind],
        request,
      );
      if (!counted) return { ok: true as const };

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: restaurant } = await supabaseAdmin
        .from("restaurants")
        .select("id, is_active")
        .eq("id", data.restaurantId)
        .maybeSingle();
      if (!restaurant?.is_active) return { ok: true as const };

      let items: { name: string; quantity: number; price: number }[] | null = null;
      let itemCount: number | null = null;
      let itemsTotal: number | null = null;
      if (data.kind === "whatsapp_order" && data.items?.length) {
        const { data: catalog } = await supabaseAdmin
          .from("menu_items")
          .select("id, name, price")
          .eq("restaurant_id", data.restaurantId)
          .in(
            "id",
            data.items.map((line) => line.menuItemId),
          );
        const { buildContactOrderItems } = await import("./contact-events");
        const built = buildContactOrderItems(data.items, catalog ?? []);
        items = built.items;
        itemCount = built.itemCount;
        itemsTotal = built.itemsTotal;
      }

      const { error } = await supabaseAdmin.from("contact_events").insert({
        restaurant_id: data.restaurantId,
        kind: data.kind,
        source: data.source,
        items,
        item_count: itemCount,
        items_total: itemsTotal,
      });
      if (error) {
        const { isMissingContactEventsTable } = await import("./contact-events");
        if (!isMissingContactEventsTable(error)) {
          console.error("[contact-events] insert failed", error.message);
        }
      }
    } catch (error) {
      console.error("[contact-events]", error instanceof Error ? error.message : error);
    }
    return { ok: true as const };
  });

/** Kurucu raporu: son N günün yönlendirmeleri, işletme bazında ve son siparişler. */
export const getContactEventReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        days: z
          .number()
          .int()
          .refine((value) => (CONTACT_REPORT_DAYS as readonly number[]).includes(value)),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const since = new Date(Date.now() - data.days * 24 * 60 * 60_000).toISOString();
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows, error } = await supabaseAdmin
        .from("contact_events")
        .select(
          "id, restaurant_id, kind, source, items, item_count, items_total, created_at, restaurants(name)",
        )
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(REPORT_ROW_LIMIT);
      const { isMissingContactEventsTable, summarizeContactEvents } =
        await import("./contact-events");
      if (error) {
        if (isMissingContactEventsTable(error)) return { ready: false as const };
        throw new Error(error.message);
      }
      const list = (rows ?? []) as unknown as ContactEventRow[];
      return {
        ready: true as const,
        report: summarizeContactEvents(list, data.days, list.length >= REPORT_ROW_LIMIT),
      };
    }),
  );
