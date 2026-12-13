import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  WHATSAPP_TEMPLATES,
  buildTemplatePayload,
  buildTextPayload,
  canReplyFreely,
  customerTemplateForStatus,
  describeTemplateEvent,
  deliveryLabel,
  formatWhatsAppId,
  groupWhatsAppConversations,
  isTemplateParamMismatch,
  orderItemsSummary,
  parseWhatsAppWebhook,
  renderTemplate,
  shouldAdvanceStatus,
  templateParam,
  toWhatsAppId,
  type WhatsAppMessageRow,
} from "@/lib/whatsapp";
import { verifyMetaSignature } from "@/lib/whatsapp.server";
import { FOUNDER_SECTIONS, visibleFounderSections } from "@/lib/founder-nav";
import { LEGAL_DOCUMENTS, LEGAL_VERSIONS } from "@/lib/legal";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("numara ve şablon değişkenleri", () => {
  it("Türkiye numarası WhatsApp kimliğine çevriliyor", () => {
    expect(toWhatsAppId("0532 000 00 00")).toBe("905320000000");
    expect(toWhatsAppId("+90 (532) 000-00-00")).toBe("905320000000");
    expect(toWhatsAppId("5320000000")).toBe("905320000000");
    expect(toWhatsAppId("0090 532 000 00 00")).toBe("905320000000");
    expect(toWhatsAppId("123")).toBe(null);
    expect(toWhatsAppId(null)).toBe(null);
    expect(formatWhatsAppId("905320000000")).toBe("+90 532 000 00 00");
  });

  it("değişkende satır sonu, sekme, art arda boşluk ve boş değer kalmıyor", () => {
    expect(templateParam("Ahmet\nYılmaz\t  Bey")).toBe("Ahmet Yılmaz Bey");
    expect(templateParam("   ")).toBe("-");
    expect(templateParam(null)).toBe("-");
    expect(templateParam("x".repeat(50), 10)).toBe(`${"x".repeat(9)}…`);
  });

  it("sipariş özeti kısa kalıyor", () => {
    expect(
      orderItemsSummary([
        { name: "Lahmacun", quantity: 2 },
        { name: "Ayran", quantity: 1 },
      ]),
    ).toBe("2× Lahmacun, 1× Ayran");
    const many = Array.from({ length: 30 }, (_, index) => ({
      name: `Ürün adı uzun ${index}`,
      quantity: 1,
    }));
    const summary = orderItemsSummary(many, 80);
    expect(summary.length).toBeLessThanOrEqual(100);
    expect(summary).toMatch(/ve \d+ ürün daha$/);
  });

  it("teslimat satırı işletmenin teslimat türünden", () => {
    expect(deliveryLabel("gel_al")).toBe("Gel-al (müşteri gelip alacak)");
    expect(deliveryLabel("kargo")).toBe("Kargo");
    expect(deliveryLabel("kurye")).toBe("Adrese teslim");
    expect(deliveryLabel(null)).toBe("Adrese teslim");
  });
});

describe("hangi durumda hangi şablon", () => {
  it("onay mesajı hazırlanmaya başlayınca; yolda / gel-al hazır; iptal; teslimde yok", () => {
    expect(customerTemplateForStatus("confirmed", "kurye")).toBe(null);
    expect(customerTemplateForStatus("preparing", "kurye")).toBe("musteri_siparis_onaylandi");
    expect(customerTemplateForStatus("on_the_way", "kurye")).toBe("musteri_siparis_yolda");
    expect(customerTemplateForStatus("on_the_way", "gel_al")).toBe("musteri_siparis_hazir_gel_al");
    expect(customerTemplateForStatus("cancelled", "kargo")).toBe("musteri_siparis_iptal");
    expect(customerTemplateForStatus("delivered", "kurye")).toBe(null);
  });

  it("şablon metinleri Meta'ya girilenlerle aynı", () => {
    expect(
      renderTemplate(WHATSAPP_TEMPLATES.vendorNewOrder, [
        "Ahmet Y.",
        "2× Lahmacun, 1× Ayran",
        "180 ₺",
        "Adrese teslim",
      ]),
    ).toBe(
      "Silvan Cebimde üzerinden yeni bir sipariş aldınız.\n\nMüşteri: Ahmet Y.\nSipariş: 2× Lahmacun, 1× Ayran\nTutar: 180 ₺\nTeslimat: Adrese teslim\n\nSiparişi onaylamak için işletme panelinize girin.",
    );
    expect(renderTemplate(WHATSAPP_TEMPLATES.customerCancelled, ["Kahve Diyarı", "180 ₺"])).toBe(
      "Siparişiniz iptal edildi.\n\nİşletme: Kahve Diyarı\nTutar: 180 ₺\n\nSorunuz olursa bu mesaja cevap yazabilirsiniz.",
    );
  });
});

describe("Cloud API gövdesi", () => {
  it("şablon Türkçe, gövde değişkenleri sırayla; düğme yalnız istenirse", () => {
    const plain = buildTemplatePayload({
      to: "905320000000",
      template: "musteri_siparis_yolda",
      params: ["Kahve Diyarı"],
    });
    expect(plain).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "905320000000",
      type: "template",
      template: {
        name: "musteri_siparis_yolda",
        language: { code: "tr" },
        components: [{ type: "body", parameters: [{ type: "text", text: "Kahve Diyarı" }] }],
      },
    });
    const withButton = buildTemplatePayload({
      to: "905320000000",
      template: "musteri_siparis_onaylandi",
      params: ["Kahve Diyarı", "180 ₺"],
      urlButtonParam: "order-1",
    });
    expect(withButton.template.components?.[1]).toEqual({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: "order-1" }],
    });
    expect(buildTextPayload("905320000000", "Merhaba").text).toEqual({
      preview_url: false,
      body: "Merhaba",
    });
  });

  it("değişken sayısı uymazsa düğmeyle yeniden denenir", () => {
    expect(isTemplateParamMismatch(132000)).toBe(true);
    expect(isTemplateParamMismatch(131008)).toBe(true);
    expect(isTemplateParamMismatch(131026)).toBe(false);
    const server = read("src/lib/whatsapp.server.ts");
    expect(server).toContain("isTemplateParamMismatch(result.code) && input.urlButtonParam");
  });
});

describe("web kancası", () => {
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ wa_id: "905320000000", profile: { name: "Ayşe" } }],
              messages: [
                {
                  id: "wamid.1",
                  from: "905320000000",
                  timestamp: "1796650000",
                  type: "text",
                  text: { body: "Siparişim nerede?" },
                },
                {
                  id: "wamid.2",
                  from: "905320000000",
                  timestamp: "1796650010",
                  type: "image",
                  image: { caption: "fiş" },
                },
              ],
              statuses: [
                { id: "wamid.out1", status: "delivered" },
                {
                  id: "wamid.out2",
                  status: "failed",
                  errors: [{ code: 131026, title: "Undeliverable" }],
                },
              ],
            },
          },
        ],
      },
    ],
  };

  it("gelen mesajlar ve durumlar ayıklanıyor", () => {
    const parsed = parseWhatsAppWebhook(payload);
    expect(parsed.messages).toEqual([
      {
        waMessageId: "wamid.1",
        waId: "905320000000",
        contactName: "Ayşe",
        body: "Siparişim nerede?",
        timestamp: new Date(1796650000 * 1000).toISOString(),
      },
      {
        waMessageId: "wamid.2",
        waId: "905320000000",
        contactName: "Ayşe",
        body: "[Fotoğraf] fiş",
        timestamp: new Date(1796650010 * 1000).toISOString(),
      },
    ]);
    expect(parsed.statuses).toEqual([
      { waMessageId: "wamid.out1", status: "delivered", errorCode: null, errorMessage: null },
      {
        waMessageId: "wamid.out2",
        status: "failed",
        errorCode: 131026,
        errorMessage: "Undeliverable",
      },
    ]);
    expect(parseWhatsAppWebhook({ object: "page" })).toEqual({
      messages: [],
      statuses: [],
      templates: [],
    });
    expect(parseWhatsAppWebhook("çöp")).toEqual({ messages: [], statuses: [], templates: [] });
  });

  it("durum geri gitmiyor (okundu sonrası gelen 'iletildi' yok sayılır)", () => {
    expect(shouldAdvanceStatus("sent", "delivered")).toBe(true);
    expect(shouldAdvanceStatus("read", "delivered")).toBe(false);
    expect(shouldAdvanceStatus("pending", "failed")).toBe(true);
  });

  it("imza doğrulaması", () => {
    const raw = JSON.stringify(payload);
    const signature = `sha256=${createHmac("sha256", "gizli").update(raw).digest("hex")}`;
    expect(verifyMetaSignature(raw, signature, "gizli")).toBe(true);
    expect(verifyMetaSignature(raw, signature, "baska")).toBe(false);
    expect(verifyMetaSignature(`${raw} `, signature, "gizli")).toBe(false);
    expect(verifyMetaSignature(raw, null, "gizli")).toBe(false);
    expect(verifyMetaSignature(raw, "md5=abc", "gizli")).toBe(false);
  });

  it("imza doğrulanmadan kayıt yazılmıyor; gizli ayar yoksa kapalı", () => {
    const route = read("src/routes/api/public/whatsapp.webhook.ts");
    expect(route.indexOf("verifyMetaSignature(raw")).toBeGreaterThan(-1);
    expect(route.indexOf("verifyMetaSignature(raw")).toBeLessThan(
      route.indexOf('from("whatsapp_messages")'),
    );
    expect(route).toContain('json(503, { error: "whatsapp_not_configured" })');
    expect(route).toContain('json(401, { error: "invalid_signature" })');
  });
});

describe("gelen kutusu", () => {
  const row = (over: Partial<WhatsAppMessageRow>): WhatsAppMessageRow => ({
    id: Math.random().toString(36),
    direction: "in",
    wa_id: "905320000000",
    contact_name: null,
    body: "",
    template_name: null,
    status: "received",
    error: null,
    read_at: null,
    created_at: "2026-12-07T10:00:00.000Z",
    order_id: null,
    ...over,
  });

  it("kişilere göre gruplanıyor, okunmamış sayılıyor, en son konuşulan üstte", () => {
    const list = groupWhatsAppConversations([
      row({ body: "Merhaba", contact_name: "Ayşe", created_at: "2026-12-07T10:00:00.000Z" }),
      row({ body: "Orada mısınız?", created_at: "2026-12-07T10:05:00.000Z" }),
      row({
        direction: "out",
        body: "Buyurun",
        status: "read",
        created_at: "2026-12-07T10:06:00.000Z",
      }),
      row({
        wa_id: "905550000000",
        body: "Fiyat?",
        read_at: "2026-12-07T09:00:00.000Z",
        created_at: "2026-12-07T08:00:00.000Z",
      }),
    ]);
    expect(list.map((item) => item.waId)).toEqual(["905320000000", "905550000000"]);
    expect(list[0]).toMatchObject({
      name: "Ayşe",
      lastBody: "Buyurun",
      lastDirection: "out",
      unread: 2,
      lastInboundAt: "2026-12-07T10:05:00.000Z",
    });
    expect(list[1]?.unread).toBe(0);
  });

  it("serbest cevap yalnız 24 saat içinde", () => {
    const now = Date.parse("2026-12-07T12:00:00.000Z");
    expect(canReplyFreely("2026-12-07T10:00:00.000Z", now)).toBe(true);
    expect(canReplyFreely("2026-12-06T11:00:00.000Z", now)).toBe(false);
    expect(canReplyFreely(null, now)).toBe(false);
    const fns = read("src/lib/whatsapp.functions.ts");
    expect(fns).toContain("if (!canReplyFreely(lastInbound?.created_at ?? null))");
  });

  it("gelen kutusu yalnız kurucuda (bölge yöneticisi görmüyor)", () => {
    const tabs = FOUNDER_SECTIONS.find((section) => section.id === "siparisler")?.tabs ?? [];
    // 0850 hattı pasif: gelen kutusu sekmesi gösterilmez.
    expect(tabs.map((item) => item.id)).toEqual(["siparisler", "yonlendirmeler"]);
    const manager = visibleFounderSections(false).flatMap((section) =>
      section.tabs.map((item) => item.id),
    );
    expect(manager).not.toContain("whatsapp");
    const fns = read("src/lib/whatsapp.functions.ts");
    expect(fns.match(/await assertOwner\(context\);/g)?.length).toBe(8);
  });
});

describe("izin ve sipariş akışı", () => {
  it("ödeme sayfasında izin kutusu varsayılan boş ve siparişe gidiyor", () => {
    const page = read("src/routes/odeme.tsx");
    expect(page).toContain("const [whatsappUpdates, setWhatsappUpdates] = useState(false);");
    // 0850 hattı pasifken kutu gösterilmez ve izin siparişe yazılmaz.
    expect(page).toContain("whatsapp_updates: PLATFORM_WHATSAPP_ACTIVE && whatsappUpdates,");
    expect(page).toContain(") : PLATFORM_WHATSAPP_ACTIVE ? (");
    const orders = read("src/lib/orders.functions.ts");
    expect(orders).toContain(
      "if (data.whatsapp_updates) await recordWhatsAppConsent(placed.id, context.userId);",
    );
  });

  it("müşteriye yalnız izin verdiyse; işletmeye yalnız ayar açıksa", () => {
    const customer = read("src/lib/order-customer-alert.server.ts");
    expect(customer).toContain("if (error || !order || !order.whatsapp_updates) return;");
    const vendor = read("src/lib/order-vendor-alert.server.ts");
    expect(vendor).toContain("if (!restaurant || !restaurant.whatsapp_order_alerts) return;");
  });

  it("anahtar yoksa hiçbir şey gönderilmiyor; aynı sipariş için şablon bir kez", () => {
    const server = read("src/lib/whatsapp.server.ts");
    expect(server).toContain('if (!whatsappConfigured()) return "skipped";');
    expect(server).toContain('if (isUniqueViolation(claim.error)) return "duplicate";');
    const sql = read("supabase/migrations/20261207120000_whatsapp_messages.sql");
    expect(sql).toContain("ON public.whatsapp_messages (order_id, template_name)");
    expect(sql).toContain(
      "REVOKE ALL ON TABLE public.whatsapp_messages FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain(
      "ADD COLUMN IF NOT EXISTS whatsapp_updates boolean NOT NULL DEFAULT false",
    );
    expect(sql).toContain(
      "ADD COLUMN IF NOT EXISTS whatsapp_order_alerts boolean NOT NULL DEFAULT false",
    );
  });
});

describe("şablon onayı bildirimi", () => {
  const event = (field: string, value: Record<string, unknown>) => ({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ field, value }] }],
  });

  it("onay / ret / kategori değişikliği ayıklanıyor", () => {
    const approved = parseWhatsAppWebhook(
      event("message_template_status_update", {
        event: "APPROVED",
        message_template_name: "musteri_siparis_yolda",
        message_template_language: "tr",
        reason: "NONE",
      }),
    ).templates;
    expect(approved).toEqual([
      {
        name: "musteri_siparis_yolda",
        language: "tr",
        kind: "status",
        value: "APPROVED",
        reason: null,
        previousCategory: null,
      },
    ]);
    expect(describeTemplateEvent(approved[0]!)).toEqual({
      title: "WhatsApp şablonu onaylandı",
      body: "musteri_siparis_yolda",
    });

    const rejected = parseWhatsAppWebhook(
      event("message_template_status_update", {
        event: "REJECTED",
        message_template_name: "musteri_siparis_iptal",
        reason: "INVALID_FORMAT",
      }),
    ).templates[0]!;
    expect(describeTemplateEvent(rejected)).toEqual({
      title: "WhatsApp şablonu reddedildi",
      body: "musteri_siparis_iptal — sebep: INVALID_FORMAT",
    });

    const recategorized = parseWhatsAppWebhook(
      event("template_category_update", {
        message_template_name: "isletme_yeni_siparis",
        previous_category: "UTILITY",
        new_category: "MARKETING",
      }),
    ).templates[0]!;
    expect(recategorized).toMatchObject({ kind: "category", value: "MARKETING" });
    expect(describeTemplateEvent(recategorized).body).toContain("mesaj başı ücret artar");
  });

  it("web kancası şablon olayını denetim kaydına yazıyor; panel son durumu gösteriyor", () => {
    const route = read("src/routes/api/public/whatsapp.webhook.ts");
    expect(route).toContain("for (const event of templates) await recordTemplateEvent(event);");
    expect(route).not.toContain("push.server");
    expect(route).toContain('"whatsapp.template_status"');
    const audit = read("src/components/founder/AuditLogPanel.tsx");
    expect(audit).toContain('"whatsapp.template_status"');
  });
});

describe("gizlilik metinleri", () => {
  it("gizlilik politikası ve müşteri aydınlatması 0850'nin pasif olduğunu ve WhatsApp duyurularını anlatıyor", () => {
    const privacy = LEGAL_DOCUMENTS.privacy.paragraphs.join("\n");
    expect(privacy).toContain("## WhatsApp duyuruları");
    expect(privacy).toContain("otomatik sipariş bildirimi göndermez");
    expect(privacy).toContain("ayrıca izin verdiyseniz");
    expect(privacy).toContain("KVKK m.9");
    expect(privacy).not.toContain("0850");
    const kvkk = LEGAL_DOCUMENTS.kvkk.paragraphs.join("\n");
    expect(kvkk).toContain("WhatsApp Business üzerinden");
    expect(kvkk).not.toContain("telefon doğrulama");
    expect(LEGAL_VERSIONS.privacy).toBe(7);
    expect(LEGAL_VERSIONS.kvkk).toBe(7);
    // Şartlar değişmedi: kullanıcıdan yeniden onay istenmez.
    expect(LEGAL_VERSIONS.terms).toBe(3);
  });
});

describe("hazır cevaplar ve şablon durumu", () => {
  it("beş şablon her zaman listeleniyor; son olay geçerli", async () => {
    const { latestTemplateStates, templateStateLabel } = await import("@/lib/whatsapp");
    const states = latestTemplateStates([
      {
        action: "whatsapp.template_status",
        detail: { template: "musteri_siparis_yolda", value: "APPROVED" },
        created_at: "2026-12-07T21:00:00.000Z",
      },
      {
        action: "whatsapp.template_status",
        detail: { template: "musteri_siparis_yolda", value: "REJECTED", reason: "X" },
        created_at: "2026-12-07T20:00:00.000Z",
      },
      {
        action: "whatsapp.template_category",
        detail: { template: "isletme_yeni_siparis", value: "MARKETING" },
        created_at: "2026-12-07T20:30:00.000Z",
      },
      {
        action: "whatsapp.template_status",
        detail: { template: "isletme_yeni_siparis", value: "APPROVED" },
        created_at: "2026-12-07T20:10:00.000Z",
      },
    ]);
    // Beş sipariş şablonu + telefon doğrulama şablonu.
    expect(states).toHaveLength(6);
    const byName = new Map(states.map((state) => [state.name, state]));
    expect(templateStateLabel(byName.get("musteri_siparis_yolda")!)).toEqual({
      label: "Onaylı",
      tone: "ok",
    });
    expect(templateStateLabel(byName.get("isletme_yeni_siparis")!)).toEqual({
      label: "Onaylı · Pazarlama",
      tone: "warn",
    });
    expect(templateStateLabel(byName.get("musteri_siparis_iptal")!)).toEqual({
      label: "Onay bekleniyor",
      tone: "wait",
    });
  });

  it("hazır cevap dokununca kutuya ekleniyor, gönderilmiyor; tablo yalnız sunucuda", () => {
    const inbox = read("src/components/founder/WhatsAppInboxPanel.tsx");
    expect(inbox).toContain("<QuickReplyChips");
    expect(inbox).toMatch(/onPick=\{\(body\) =>\s*setDraft/);
    const sql = read("supabase/migrations/20261207200000_whatsapp_quick_replies.sql");
    expect(sql).toContain(
      "REVOKE ALL ON TABLE public.whatsapp_quick_replies FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain("WHERE NOT EXISTS (SELECT 1 FROM public.whatsapp_quick_replies)");
  });
});

describe("yalnız WhatsApp kaldı", () => {
  it("müşteriye push, e-posta bildirimi ve Bildirimler sayfası yok (yetkili bildirimi hariç)", async () => {
    const { existsSync } = await import("node:fs");
    // fcm.server.ts 13 Aralık 2026'da yalnız yetkili bildirimleri için geri
    // geldi (staff-push.*); müşteri/işletme bildirimi hâlâ yok.
    for (const path of [
      "src/lib/push.server.ts",
      "src/lib/push.functions.ts",
      "src/lib/notifications.server.ts",
      "src/routes/bildirimler.tsx",
      "src/components/notifications/PushPermissionPrompt.tsx",
      "src/lib/email-templates/new-order.tsx",
    ]) {
      expect(existsSync(resolve(__dirname, "../..", path)), path).toBe(false);
    }
    expect(read("src/routes/__root.tsx")).not.toMatch(/FcmTokenBridge|PushPermissionPrompt/);
    expect(read("src/components/layout/Header.tsx")).not.toContain('to="/bildirimler"');
    // Eski service worker kendini kaldırıyor.
    expect(read("public/sw.js")).toContain("self.registration.unregister()");
  });
});

describe("şablon durumu: Meta'dan canlı okuma", () => {
  it("canlı durum kayıttaki eksik durumu tamamlar; listede olmayan şablon 'oluşturulmadı' görünür", async () => {
    const { latestTemplateStates, mergeLiveTemplateStates, templateStateLabel } =
      await import("@/lib/whatsapp");
    const states = latestTemplateStates([]);
    const live = new Map([
      ["isletme_yeni_siparis", { status: "APPROVED", category: "UTILITY" }],
      ["musteri_siparis_yolda", { status: "PENDING", category: "UTILITY" }],
    ]);
    const merged = new Map(mergeLiveTemplateStates(states, live).map((s) => [s.name, s]));
    expect(templateStateLabel(merged.get("isletme_yeni_siparis")!).label).toBe("Onaylı");
    expect(templateStateLabel(merged.get("musteri_siparis_yolda")!).label).toBe("İnceleniyor");
    expect(templateStateLabel(merged.get("telefon_dogrulama")!).label).toBe(
      "Meta'da oluşturulmadı",
    );
  });

  it("Meta okunamazsa kayıttaki durum aynen kalır", async () => {
    const { latestTemplateStates, mergeLiveTemplateStates } = await import("@/lib/whatsapp");
    const states = latestTemplateStates([]);
    expect(mergeLiveTemplateStates(states, null)).toEqual(states);
  });
});
