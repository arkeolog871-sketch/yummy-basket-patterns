import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  businessToCustomerText,
  contactLinks,
  customerAutoReply,
  customerToBusinessText,
  orderCode,
  whatsappChatLink,
} from "@/lib/order-contact";
import { pickInboundRoute } from "@/lib/whatsapp-routing.server";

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
  it("müşteriye otomatik cevap işletmenin telefonunu ve WhatsApp'ını verir", () => {
    const reply = customerAutoReply({
      businessName: "Kahve Diyarı",
      businessPhone: "05321234567",
      orderId: ORDER,
    });
    expect(reply).toContain("işletmeye iletilmez");
    expect(reply).toContain("Telefon: 0532 123 45 67");
    expect(reply).toContain("WhatsApp: https://wa.me/905321234567");
  });
});

describe("gelen mesajın yönlendirilmesi", () => {
  const businesses = [{ id: "r1", contact_phone: "0532 111 22 33" }];
  const orders = [
    { id: "o2", phone: "0544 999 88 77", restaurant_id: "r2" },
    { id: "o1", phone: "05449998877", restaurant_id: "r1" },
  ];
  it("işletme numarası işletme sayılır", () => {
    expect(pickInboundRoute("905321112233", businesses, orders)).toEqual({
      kind: "business",
      restaurantId: "r1",
    });
  });
  it("müşteri en son siparişinin işletmesine yönlendirilir", () => {
    expect(pickInboundRoute("905449998877", businesses, orders)).toEqual({
      kind: "customer",
      restaurantId: "r2",
      orderId: "o2",
    });
  });
  it("tanınmayan numara", () => {
    expect(pickInboundRoute("905000000000", businesses, orders)).toEqual({ kind: "unknown" });
  });
});

describe("bağlantılar", () => {
  it("web kancası yalnız yeni mesajları yönlendirir", () => {
    const route = readFileSync("src/routes/api/public/whatsapp.webhook.ts", "utf8");
    expect(route).toContain("if (!error) newSenders.add(message.waId)");
    expect(route).toContain("routeInboundMessage(waId)");
  });
  it("müşteri sipariş sayfasında ve işletme panelinde iletişim düğmeleri var", () => {
    expect(readFileSync("src/routes/siparis.$id.tsx", "utf8")).toContain("<BusinessContactCard");
    expect(readFileSync("src/routes/vendor.dashboard.tsx", "utf8")).toContain(
      "<CustomerContactButtons",
    );
    expect(readFileSync("src/lib/orders.functions.ts", "utf8")).toContain("business_phone:");
  });
});
