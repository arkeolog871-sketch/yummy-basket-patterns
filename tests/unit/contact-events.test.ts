import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildContactOrderItems,
  contactCustomerLabel,
  isMissingContactEventsTable,
  summarizeContactEvents,
  type ContactEventRow,
} from "@/lib/contact-events";
import { FOUNDER_SECTIONS, visibleFounderSections } from "@/lib/founder-nav";

const A = "557b3793-1b1c-4198-817a-a31f6db43eb4";
const B = "11111111-1111-4111-8111-111111111111";
const M1 = "22222222-2222-4222-8222-222222222222";
const M2 = "33333333-3333-4333-8333-333333333333";

const read = (path: string) => readFileSync(path, "utf8");

function row(partial: Partial<ContactEventRow>): ContactEventRow {
  return {
    id: crypto.randomUUID(),
    restaurant_id: A,
    kind: "call",
    source: "business_page",
    items: null,
    item_count: null,
    items_total: null,
    created_at: "2026-12-08T10:00:00.000Z",
    restaurants: { name: "Simpil Çiftliği" },
    ...partial,
  };
}

describe("WhatsApp siparişi kaydı", () => {
  it("ürün adı ve fiyatı menüden alınır, bilinmeyen ürün atlanır", () => {
    const built = buildContactOrderItems(
      [
        { menuItemId: M1, quantity: 2 },
        { menuItemId: M2, quantity: 1 },
        { menuItemId: "44444444-4444-4444-8444-444444444444", quantity: 3 },
      ],
      [
        { id: M1, name: "Süt", price: "45.50" },
        { id: M2, name: "Yumurta", price: 120 },
      ],
    );
    expect(built.items).toEqual([
      { name: "Süt", quantity: 2, price: 45.5 },
      { name: "Yumurta", quantity: 1, price: 120 },
    ]);
    expect(built.itemCount).toBe(3);
    expect(built.itemsTotal).toBe(211);
  });

  it("rapor işletme ve müşteri bazında sayar, son hareketleri kimin yaptığıyla listeler", () => {
    const people = new Map([
      ["u1", { name: "Ayşe Yılmaz", phone: "05321112233", email: "ayse@example.com" }],
      ["u2", { name: null, phone: null, email: "mehmet@example.com" }],
    ]);
    const report = summarizeContactEvents(
      [
        row({
          kind: "whatsapp_order",
          source: "checkout",
          user_id: "u1",
          items: [{ name: "Süt", quantity: 2, price: 45.5 }],
          item_count: 2,
          items_total: "91.00",
          created_at: "2026-12-08T12:00:00.000Z",
        }),
        row({ kind: "call", user_id: "u1" }),
        row({ kind: "whatsapp_chat", user_id: "u2" }),
        row({ restaurant_id: B, kind: "call", user_id: "u1", restaurants: { name: "Fırın" } }),
        row({ kind: "call" }),
        row({ kind: "unknown", user_id: "u3" }),
      ],
      7,
      false,
      people,
    );
    expect(report.totals).toEqual({
      whatsappOrders: 1,
      calls: 3,
      whatsappChats: 1,
      ordersTotal: 91,
      customers: 2,
      anonymous: 1,
      whatsappOrderPeople: 1,
      callPeople: 1,
      whatsappChatPeople: 1,
    });
    expect(report.businesses[0]).toMatchObject({
      restaurantId: A,
      whatsappOrders: 1,
      calls: 2,
      whatsappChats: 1,
      ordersTotal: 91,
      total: 4,
      customers: 2,
    });
    expect(report.businesses[1]).toMatchObject({ name: "Fırın", calls: 1, customers: 1 });
    expect(report.customers[0]).toMatchObject({
      userId: "u1",
      name: "Ayşe Yılmaz",
      phone: "05321112233",
      email: "ayse@example.com",
      whatsappOrders: 1,
      calls: 2,
      ordersTotal: 91,
      businesses: 2,
      lastAt: "2026-12-08T12:00:00.000Z",
    });
    expect(contactCustomerLabel(report.customers[1]!)).toBe("mehmet@example.com");
    expect(contactCustomerLabel(null)).toBe("Girişsiz");
    expect(report.activity).toHaveLength(5);
    expect(report.activity[0]).toMatchObject({
      kind: "whatsapp_order",
      businessName: "Simpil Çiftliği",
      customer: { userId: "u1", name: "Ayşe Yılmaz" },
      itemCount: 2,
      itemsTotal: 91,
      items: [{ name: "Süt", quantity: 2, price: 45.5 }],
    });
    expect(report.activity.filter((entry) => entry.customer === null)).toHaveLength(1);
  });

  it("tablo yoksa kayıt sessizce atlanır", () => {
    expect(isMissingContactEventsTable({ code: "42P01" })).toBe(true);
    expect(isMissingContactEventsTable({ code: "PGRST205" })).toBe(true);
    expect(isMissingContactEventsTable({ code: "23514", message: "check" })).toBe(false);
    expect(isMissingContactEventsTable(null)).toBe(false);
  });
});

describe("kayıt düğmelere bağlı", () => {
  it("ödeme: WhatsApp açılmadan önce sepet kaydedilir", () => {
    const page = read("src/routes/odeme.tsx");
    const track = page.indexOf('kind: "whatsapp_order"');
    expect(track).toBeGreaterThan(0);
    expect(track).toBeLessThan(page.indexOf("openWhatsAppHref(href);"));
    expect(page).toContain("menuItemId: line.menuItemId, quantity: line.quantity");
  });

  it("işletme, sipariş ve reklam sayfasındaki Ara / WhatsApp dokunuşları kaydedilir", () => {
    const call = read("src/components/business/CallButton.tsx");
    expect(call).toContain('source = "business_page"');
    expect(call).toContain('kind: "call", source }');
    expect(call).toContain('kind: "whatsapp_chat", source }');
    // Sabit hatlı işletmede ödeme sayfasındaki "Ara" da kaydedilir.
    expect(read("src/routes/odeme.tsx")).toContain('source="checkout"');
    expect(read("src/routes/restoran.$slug.tsx")).toContain("restaurantId={restaurant.id}");
    const order = read("src/routes/siparis.$id.tsx");
    expect(order).toContain('kind: "call", source: "order_page"');
    expect(order).toContain('kind: "whatsapp_chat", source: "order_page"');
    const ad = read("src/components/ads/AdPageView.tsx");
    expect(ad).toContain('kind: "call", source: "ad_page"');
    expect(ad).toContain('kind: "whatsapp_chat", source: "ad_page"');
  });

  it("kayıt sunucuda: fiyat menüden, tablo yalnız sunucuya açık, rapor yalnız kurucuya", () => {
    const fn = read("src/lib/contact-events.functions.ts");
    expect(fn).toContain('.from("menu_items")');
    expect(fn).toContain('.eq("restaurant_id", data.restaurantId)');
    expect(fn).toContain("assertFounder(");
    expect(fn).toContain("allowRateLimited(");
    const sql = read("drizzle/migrations/0009_add_contact_events.sql");
    expect(sql).toContain(
      "REVOKE ALL ON TABLE public.contact_events FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).not.toMatch(/street|address|phone/i);
    // Müşteri hesabı (0010) kaydedilir; kimlik istemciden değil oturum anahtarından.
    expect(read("drizzle/migrations/0010_add_contact_event_user.sql")).toContain("user_id uuid");
    expect(fn).toContain("user_id: await optionalUserId(request)");
    expect(fn).toContain("supabaseAdmin.auth.getUser(token)");
  });

  it("panelde Siparişler → Yönlendirmeler yalnız kurucuya görünür", () => {
    const orders = FOUNDER_SECTIONS.find((section) => section.id === "siparisler");
    expect(orders?.tabs.map((item) => item.id)).toContain("yonlendirmeler");
    const regional = visibleFounderSections(false).flatMap((s) => s.tabs.map((t) => t.id));
    expect(regional).not.toContain("yonlendirmeler");
    expect(read("src/routes/kurucu.tsx")).toContain("<ContactReportPanel />");
  });
});
