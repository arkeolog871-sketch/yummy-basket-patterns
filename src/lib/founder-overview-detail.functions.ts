import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";
import { ORDER_STATUS_LABELS, formatDateTime, formatPrice } from "./format";

/**
 * Genel durum kartlarının ayrıntısı.
 *
 * Kartlar yalnızca sayı gösteriyordu: hangi işletmenin WhatsApp bildirimi
 * kapalı, hangi işletmenin vitrini boş, açık siparişte kim bekliyor — hiçbiri
 * görünmüyordu. Sayının arkasındaki satırları
 * göstermek, panelin tek tıkla eyleme dönüşmesini sağlıyor.
 *
 * Tek ve aynı biçimde satır döndürüyoruz ki arayüz her ölçüt için ayrı tablo
 * çizmek zorunda kalmasın.
 */

export type OverviewDetailRow = {
  id: string;
  primary: string;
  secondary: string | null;
  meta: string | null;
  /** Satırın vurgusu: iyi durum yeşil, sorunlu satır kırmızı. */
  tone: "ok" | "warn" | null;
};

export type OverviewDetail = {
  title: string;
  note: string | null;
  rows: OverviewDetailRow[];
};

const OPEN_STATUSES = ["pending", "confirmed", "preparing", "on_the_way"] as const;

/** Bir listede gösterilecek en fazla satır; panel özet kalmalı, rapor değil. */
const ROW_LIMIT = 50;

const detailSchema = z.object({
  metric: z.enum([
    "users",
    "whatsapp",
    "businesses",
    "emptyCatalog",
    "withoutWhatsApp",
    "openOrders",
    "orders",
  ]),
});

type AdminUser = { id: string; email: string | null; created_at: string };

/** Kayıtlı kullanıcılar ve profil adları. */
async function loadUsers(): Promise<{
  users: AdminUser[];
  nameById: Map<string, string | null>;
}> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const users: AdminUser[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    users.push(
      ...data.users.map((user) => ({
        id: user.id,
        email: user.email ?? null,
        created_at: user.created_at,
      })),
    );
    if (data.users.length < 200) break;
  }

  const profiles = await supabaseAdmin.from("profiles").select("id, full_name");
  if (profiles.error) throw new Error(profiles.error.message);

  return {
    users: users.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    nameById: new Map((profiles.data ?? []).map((row) => [row.id, row.full_name])),
  };
}

export const getOverviewDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => detailSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      if (data.metric === "users") {
        const { users, nameById } = await loadUsers();
        return {
          title: "Kayıtlı kullanıcılar",
          note:
            users.length > ROW_LIMIT
              ? `En son kaydolan ${ROW_LIMIT} kişi gösteriliyor (toplam ${users.length}).`
              : null,
          rows: users.slice(0, ROW_LIMIT).map((user) => ({
            id: user.id,
            primary: nameById.get(user.id) || user.email || "Adı girilmemiş hesap",
            secondary: user.email,
            meta: formatDateTime(user.created_at),
            tone: null,
          })),
        } satisfies OverviewDetail;
      }

      if (
        data.metric === "businesses" ||
        data.metric === "emptyCatalog" ||
        data.metric === "whatsapp" ||
        data.metric === "withoutWhatsApp"
      ) {
        const [restaurants, items, openOrders] = await Promise.all([
          supabaseAdmin
            .from("restaurants")
            .select("id, name, category, is_active, contact_phone, whatsapp_order_alerts")
            .eq("is_active", true)
            .order("name"),
          supabaseAdmin.from("menu_items").select("restaurant_id").eq("is_available", true),
          supabaseAdmin.from("orders").select("restaurant_id").in("status", OPEN_STATUSES),
        ]);
        for (const row of [restaurants, items, openOrders]) {
          if (row.error) throw new Error(row.error.message);
        }
        const { toWhatsAppId } = await import("./whatsapp");

        const productCount = new Map<string, number>();
        for (const row of items.data ?? []) {
          productCount.set(row.restaurant_id, (productCount.get(row.restaurant_id) ?? 0) + 1);
        }
        const openCount = new Map<string, number>();
        for (const row of openOrders.data ?? []) {
          openCount.set(row.restaurant_id, (openCount.get(row.restaurant_id) ?? 0) + 1);
        }
        // WhatsApp'tan doğrudan sipariş: cep numarası yeterli (0850 bildirim
        // ayarı siparişin işletmeye gitmesini etkilemez).
        const whatsappOn = (restaurant: { contact_phone: string | null }) =>
          Boolean(toWhatsAppId(restaurant.contact_phone));

        // Kartın kendisi yalnızca ilgili alt kümeyi gösterir ki açılır pencere
        // uzun bir "aktif işletmeler" listesi değil, aranan soruyu yanıtlasın.
        let restaurantRows = restaurants.data ?? [];
        if (data.metric === "emptyCatalog") {
          restaurantRows = restaurantRows.filter(
            (restaurant) => (productCount.get(restaurant.id) ?? 0) === 0,
          );
        } else if (data.metric === "withoutWhatsApp") {
          restaurantRows = restaurantRows.filter((restaurant) => !whatsappOn(restaurant));
        } else if (data.metric === "whatsapp") {
          restaurantRows = restaurantRows.filter((restaurant) => whatsappOn(restaurant));
        }

        const rows = restaurantRows.map((restaurant) => {
          const products = productCount.get(restaurant.id) ?? 0;
          const open = openCount.get(restaurant.id) ?? 0;
          const canNotify = whatsappOn(restaurant);
          return {
            id: restaurant.id,
            primary: restaurant.name,
            secondary: `${restaurant.category} · ${products} ürün${open > 0 ? ` · ${open} açık sipariş` : ""}`,
            meta: canNotify
              ? "WhatsApp'tan sipariş alır"
              : restaurant.contact_phone?.trim()
                ? "cep numarası yok"
                : "telefon yok",
            tone: canNotify && products > 0 ? ("ok" as const) : ("warn" as const),
          };
        });

        if (data.metric === "emptyCatalog") {
          return {
            title: "Vitrini boş işletmeler",
            note: rows.length
              ? "Müşteri bu işletmelere girdiğinde boş sayfa görüyor. Ürün ekleyin."
              : "Vitrini boş işletme yok.",
            rows,
          } satisfies OverviewDetail;
        }
        if (data.metric === "withoutWhatsApp") {
          return {
            title: "Cep numarası olmayan işletmeler",
            note: rows.length
              ? "Bu işletmelere WhatsApp'tan sipariş gidemez; müşteri ödeme sayfasında \"İşletmeyi ara\" düğmesini görür ve siparişi telefonla verir. WhatsApp kullanan bir cep numarası eklenirse siparişler WhatsApp'a gider."
              : "Tüm işletmeler siparişi WhatsApp'tan alıyor.",
            rows,
          } satisfies OverviewDetail;
        }
        if (data.metric === "whatsapp") {
          return {
            title: "WhatsApp'tan sipariş alan işletmeler",
            note: rows.length ? null : "Henüz cep numarası olan işletme yok.",
            rows,
          } satisfies OverviewDetail;
        }
        return { title: "Aktif işletmeler", note: null, rows } satisfies OverviewDetail;
      }

      // openOrders ve orders: aynı sorgu, farklı süzgeç.
      const onlyOpen = data.metric === "openOrders";
      let query = supabaseAdmin
        .from("orders")
        .select("id, status, total, recipient_name, district, created_at, restaurants(name)")
        .order("created_at", { ascending: false })
        .limit(ROW_LIMIT);
      if (onlyOpen) query = query.in("status", OPEN_STATUSES);

      const { data: rows, error } = await query;
      if (error) throw new Error(error.message);

      return {
        title: onlyOpen ? "Açık siparişler" : "Son siparişler",
        note: onlyOpen
          ? "Teslim edilmemiş ve iptal edilmemiş siparişler."
          : `En son ${ROW_LIMIT} sipariş gösteriliyor.`,
        rows: (rows ?? []).map((order) => {
          const restaurantName =
            (order as { restaurants?: { name?: string } | null }).restaurants?.name ?? "İşletme";
          return {
            id: order.id,
            primary: `${restaurantName} · ${formatPrice(Number(order.total))}`,
            secondary: [order.recipient_name, order.district].filter(Boolean).join(" · ") || null,
            meta: `${ORDER_STATUS_LABELS[order.status] ?? order.status} · ${formatDateTime(order.created_at)}`,
            tone:
              order.status === "cancelled"
                ? ("warn" as const)
                : order.status === "delivered"
                  ? ("ok" as const)
                  : null,
          };
        }),
      } satisfies OverviewDetail;
    }),
  );
