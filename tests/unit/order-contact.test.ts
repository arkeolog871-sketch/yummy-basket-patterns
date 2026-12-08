import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  businessToCustomerText,
  contactLinks,
  customerToBusinessText,
  orderCode,
  whatsappChatLink,
} from "@/lib/order-contact";

const ORDER = "3f2a9c1e-1111-4222-8333-444455556666";

describe("doğrudan iletişim bağlantıları", () => {
  it("sipariş kodu ilk 8 hane, büyük harf", () => {
    expect(orderCode(ORDER)).toBe("3F2A9C1E");
  });
  it("cep numarasına WhatsApp bağlantısı, sabit hatta yok", () => {
    expect(whatsappChatLink("0532 123 45 67")).toBe("https://wa.me/905321234567");
    expect(whatsappChatLink("0488 123 45 67")).toBeNull();
    const links = contactLinks("0488 123 45 67");
    expect(links.telHref).toBe("tel:+904881234567");
    expect(links.whatsappHref).toBeNull();
  });
  it("hazır mesaj sipariş kodunu içerir ve bağlantıya kodlanır", () => {
    const text = customerToBusinessText({ businessName: "Kahve Diyarı", orderId: ORDER });
    expect(text).toContain("3F2A9C1E");
    expect(whatsappChatLink("05321234567", text)).toBe(
      `https://wa.me/905321234567?text=${encodeURIComponent(text)}`,
    );
    expect(
      businessToCustomerText({
        businessName: "Kahve Diyarı",
        recipientName: "Ayşe",
        orderId: ORDER,
      }),
    ).toContain("Merhaba Ayşe, Kahve Diyarı olarak");
  });
});

describe("bağlantılar", () => {
  it("müşteri sipariş sayfasında ve işletme panelinde iletişim düğmeleri var", () => {
    expect(readFileSync("src/routes/siparis.$id.tsx", "utf8")).toContain("<BusinessContactCard");
    expect(readFileSync("src/routes/vendor.dashboard.tsx", "utf8")).toContain(
      "<CustomerContactButtons",
    );
    expect(readFileSync("src/lib/orders.functions.ts", "utf8")).toContain("business_phone:");
  });
});

describe("WhatsApp doğrudan sipariş (pilot)", () => {
  const SIMPIL = "557b3793-1b1c-4198-817a-a31f6db43eb4";

  it("pilot yalnız Simpil Çiftliği", async () => {
    const { isWhatsAppDirect } = await import("@/lib/order-contact");
    expect(isWhatsAppDirect(SIMPIL)).toBe(true);
    expect(isWhatsAppDirect("00000000-0000-4000-8000-000000000000")).toBe(false);
    expect(isWhatsAppDirect(null)).toBe(false);
  });

  it("sipariş özeti: kod, ürünler, tutar, adres, not, alıcı", async () => {
    const { orderToBusinessMessage } = await import("@/lib/order-contact");
    const text = orderToBusinessMessage({
      businessName: "Simpil Çiftliği",
      orderId: ORDER,
      items: [
        { name: "Hindi göğüs", quantity: 2, unitPrice: 250 },
        { name: "Yumurta (30'lu)", quantity: 1, unitPrice: 110 },
      ],
      deliveryFee: 30,
      total: 640,
      deliveryType: "kurye",
      recipientName: "Ayşe",
      phone: "0532 123 45 67",
      street: "Atatürk Cd. No 5",
      district: "Silvan",
      city: "Diyarbakır",
      note: "Zile basmayın",
    });
    expect(text).toContain("Sipariş kodu: 3F2A9C1E");
    expect(text).toMatch(/• 2 × Hindi göğüs \(₺250,00\) = ₺500,00/);
    expect(text).toMatch(/Ara toplam: ₺610,00/);
    expect(text).toMatch(/Teslimat ücreti: ₺30,00/);
    expect(text).toMatch(/Toplam: ₺640,00/);
    expect(text).toContain("Ödeme: Kapıda");
    expect(text).toContain("Adres: Atatürk Cd. No 5, Silvan / Diyarbakır");
    expect(text).toContain("Not: Zile basmayın");
    expect(text).toContain("Alıcı: Ayşe · 0532 123 45 67");
  });

  it("gel-al siparişinde adres yerine 'gelip alacağım', durumda 'Hazır'", async () => {
    const { orderToBusinessMessage, customerStatusMessages } = await import("@/lib/order-contact");
    const text = orderToBusinessMessage({
      businessName: "X",
      orderId: ORDER,
      items: [],
      total: 10,
      deliveryType: "gel_al",
      recipientName: null,
      phone: null,
      street: "a",
      district: "b",
      city: "c",
      note: null,
    });
    expect(text).toContain("Teslimat: Gelip alacağım");
    expect(text).not.toContain("Adres:");
    const labels = customerStatusMessages({
      businessName: "X",
      recipientName: "Ali",
      orderId: ORDER,
      deliveryType: "gel_al",
    }).map((m) => m.label);
    expect(labels).toEqual(["Hazırlanıyor", "Hazır", "Teslim edildi"]);
  });

  it("pilot işletmeye 0850'den bildirim gitmez", () => {
    expect(readFileSync("src/lib/order-vendor-alert.server.ts", "utf8")).toContain(
      "if (isWhatsAppDirect(restaurant.id)) return;",
    );
    expect(readFileSync("src/lib/order-customer-alert.server.ts", "utf8")).toContain(
      "if (isWhatsAppDirect(order.restaurant_id)) return;",
    );
    const checkout = readFileSync("src/routes/odeme.tsx", "utf8");
    expect(checkout).toContain("whatsappUpdates && !isWhatsAppDirect(cart.restaurant.id)");
    // Pilot: uygulamada sipariş oluşturulmaz; düğme WhatsApp'ı sipariş
    // detaylarıyla hemen açar ve ana sayfaya atmadan onay ekranında kalır.
    expect(checkout).toContain("sendViaWhatsApp();");
    expect(checkout).toContain("openWhatsAppHref(href);");
    expect(checkout).toContain("WhatsApp'ı aç");
    expect(checkout).not.toContain("openExternalUrl(href)");
    expect(checkout).toContain("unitPrice: line.price");
    const handler = checkout.slice(
      checkout.indexOf("const sendViaWhatsApp"),
      checkout.indexOf("if (cart.lines.length === 0 || !cart.restaurant)"),
    );
    expect(handler).not.toContain("submitOrder");
  });

  it("sipariş sayfası, işletme sayfası ve panel pilotu gösterir", () => {
    expect(readFileSync("src/routes/siparis.$id.tsx", "utf8")).toContain("<WhatsAppOrderCard");
    expect(readFileSync("src/routes/restoran.$slug.tsx", "utf8")).toContain(
      "whatsapp={isWhatsAppDirect(restaurant.id)}",
    );
    expect(readFileSync("src/routes/vendor.dashboard.tsx", "utf8")).toContain(
      "customerStatusMessages(",
    );
  });

  it("uygulamada kayıt yokken sipariş kodu mesajda yer almaz", async () => {
    const { orderToBusinessMessage } = await import("@/lib/order-contact");
    const text = orderToBusinessMessage({
      businessName: "X",
      items: [{ name: "A", quantity: 1, unitPrice: 10 }],
      total: 10,
      deliveryType: "kurye",
      recipientName: null,
      phone: null,
      street: null,
      district: null,
      city: null,
      note: null,
    });
    expect(text).not.toContain("Sipariş kodu");
    expect(text).toContain("• 1 × A");
  });
});
