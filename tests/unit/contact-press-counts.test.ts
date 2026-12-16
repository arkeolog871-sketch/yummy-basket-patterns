import { describe, expect, it } from "vitest";
import { countContactPresses, summarizeContactEvents } from "@/lib/contact-events";

// 10 Aralık 2026, 10:00 Türkiye saati (07:00 UTC).
const now = new Date("2026-12-10T07:00:00Z");

describe("Arama / WhatsApp basış sayıları", () => {
  it("bugünü Türkiye saatiyle ayırır, kişileri tekil sayar", () => {
    const rows = [
      { kind: "call", user_id: "a", created_at: "2026-12-10T06:00:00Z" },
      { kind: "call", user_id: "a", created_at: "2026-12-10T05:00:00Z" },
      { kind: "call", user_id: "b", created_at: "2026-12-09T22:30:00Z" }, // TR 01:30, bugün
      { kind: "call", user_id: "c", created_at: "2026-12-09T20:00:00Z" }, // TR 23:00, dün
      { kind: "whatsapp_chat", user_id: null, created_at: "2026-12-10T06:30:00Z" },
      { kind: "whatsapp_order", user_id: "a", created_at: "2026-12-05T10:00:00Z" },
      { kind: "call", user_id: "d", created_at: "2026-12-01T10:00:00Z" }, // 7 günden eski
      { kind: "bilinmeyen", user_id: "e", created_at: "2026-12-10T06:00:00Z" },
    ];
    const { today, week } = countContactPresses(rows, now);
    expect(today.calls).toEqual({ presses: 3, people: 2 });
    expect(today.whatsappChats).toEqual({ presses: 1, people: 0 });
    expect(today.whatsappOrders).toEqual({ presses: 0, people: 0 });
    expect(week.calls).toEqual({ presses: 4, people: 3 });
    expect(week.whatsappOrders).toEqual({ presses: 1, people: 1 });
  });

  it("rapor her düğme için farklı kişi sayısını verir", () => {
    const base = {
      restaurant_id: "r",
      source: "business_page",
      items: null,
      item_count: null,
      items_total: null,
      restaurants: { name: "X" },
    };
    const report = summarizeContactEvents(
      [
        { ...base, id: "1", kind: "call", user_id: "a", created_at: "2026-12-10T06:00:00Z" },
        { ...base, id: "2", kind: "call", user_id: "a", created_at: "2026-12-10T06:01:00Z" },
        { ...base, id: "3", kind: "call", user_id: "b", created_at: "2026-12-10T06:02:00Z" },
        {
          ...base,
          id: "4",
          kind: "whatsapp_chat",
          user_id: "a",
          created_at: "2026-12-10T06:03:00Z",
        },
      ] as never,
      7,
    );
    expect(report.totals.calls).toBe(3);
    expect(report.totals.callPeople).toBe(2);
    expect(report.totals.whatsappChatPeople).toBe(1);
    expect(report.totals.whatsappOrderPeople).toBe(0);
  });
});

describe("sayaç başlangıcı", () => {
  it("dönem başlangıcı sayaç sıfırlamasından eskiye gitmez", async () => {
    const { contactCountSince, CONTACT_COUNT_START } = await import("@/lib/contact-events");
    expect(contactCountSince(7, new Date("2026-12-11T10:00:00Z"))).toBe(CONTACT_COUNT_START);
    expect(contactCountSince(1, new Date("2026-12-20T10:00:00Z"))).toBe("2026-12-19T10:00:00.000Z");
  });
});

describe("Yönlendirmeler tek ve sade tabloda birleşir", () => {
  it("ayrı işletme, müşteri ve hareket listeleri yerine ortak tabloyu kullanır", async () => {
    const { readFileSync } = await import("node:fs");
    const panel = readFileSync("src/components/founder/ContactReportPanel.tsx", "utf8");
    expect(panel).not.toContain("overflow-x-auto");
    expect(panel).not.toMatch(/min-w-\[\d+px\]/);
    expect(panel).toContain('data-testid="contact-report-table"');
    expect(panel).not.toContain('data-testid="contact-report-businesses"');
    expect(panel).not.toContain('data-testid="contact-report-customers"');
  });
});
