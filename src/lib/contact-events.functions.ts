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
  type ContactPerson,
} from "./contact-events";

const REPORT_ROW_LIMIT = 5000;
/** E-postası hesaptan tek tek okunan en fazla müşteri sayısı. */
const PEOPLE_EMAIL_LIMIT = 200;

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

async function optionalUserId(request: Request | undefined): Promise<string | null> {
  const header = request?.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  if (token.split(".").length !== 3) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    return error ? null : (data.user?.id ?? null);
  } catch {
    return null;
  }
}

/** Rapordaki müşterilerin adı, telefonu (profil) ve e-postası (hesap). */
async function loadContactPeople(userIds: string[]) {
  const people = new Map<string, ContactPerson>();
  if (userIds.length === 0) return people;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, phone")
    .in("id", userIds);
  for (const row of profiles ?? []) {
    people.set(row.id, { name: row.full_name ?? null, phone: row.phone ?? null, email: null });
  }
  const ids = userIds.slice(0, PEOPLE_EMAIL_LIMIT);
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(
      ids.slice(i, i + 10).map(async (id) => {
        try {
          const { data } = await supabaseAdmin.auth.admin.getUserById(id);
          const person = people.get(id) ?? { name: null, phone: null, email: null };
          const meta = (data.user?.user_metadata ?? {}) as Record<string, unknown>;
          people.set(id, {
            name:
              person.name ??
              (typeof meta["full_name"] === "string" ? (meta["full_name"] as string) : null),
            phone: person.phone ?? data.user?.phone ?? null,
            email: data.user?.email ?? null,
          });
        } catch {
          /* hesap silinmiş olabilir */
        }
      }),
    );
  }
  return people;
}

/**
 * Bir yönlendirme dokunuşunu kaydeder. Giriş yapmış müşterinin hesabı
 * kayda girer (oturum anahtarı sunucuda doğrulanır; istemcinin söylediği
 * kimliğe güvenilmez). Girişsiz dokunuş da sayılır; hata vermez, kayıt alınamazsa sessizce geçer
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
        user_id: await optionalUserId(request),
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
      const { contactCountSince } = await import("./contact-events");
      const since = contactCountSince(data.days);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows, error } = await supabaseAdmin
        .from("contact_events")
        .select(
          "id, restaurant_id, kind, source, user_id, items, item_count, items_total, created_at, restaurants(name)",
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
        report: summarizeContactEvents(
          list,
          data.days,
          list.length >= REPORT_ROW_LIMIT,
          await loadContactPeople([
            ...new Set(list.map((row) => row.user_id).filter((id): id is string => Boolean(id))),
          ]),
        ),
      };
    }),
  );

/** Kurucu "Bugün" ekranı: son 7 günün ve bugünün Arama / WhatsApp basışları. */
export const getContactPressCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { contactCountSince } = await import("./contact-events");
      const since = contactCountSince(7);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows, error } = await supabaseAdmin
        .from("contact_events")
        .select("kind, user_id, created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(REPORT_ROW_LIMIT);
      const { isMissingContactEventsTable, countContactPresses } = await import("./contact-events");
      if (error) {
        if (isMissingContactEventsTable(error)) return null;
        throw new Error(error.message);
      }
      return countContactPresses(rows ?? []);
    }),
  );
