import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getRequest } from "@tanstack/react-start/server";
import { finishPlacedOrder } from "@/lib/order-vendor-alert.server";

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: vi.fn(() => {
    throw new Error("No StartEvent found in AsyncLocalStorage");
  }),
}));

const ROOT = join(import.meta.dirname, "../..");

describe("vendor new-order alerts", () => {
  it("notifies only after placeOrder succeeds and keeps ok:true if notify setup fails", () => {
    const text = readFileSync(join(ROOT, "src/lib/orders.functions.ts"), "utf8");
    expect(text).toMatch(/finishPlacedOrder/);
    expect(text).toMatch(/order-vendor-alert\.server/);
    const placedAt = text.indexOf("placeOrder(");
    const notifyAt = text.indexOf("finishPlacedOrder");
    const isolatedReturn = text.indexOf(
      "return { ok: true as const, ...placed, business_phone: businessPhone }",
    );
    expect(placedAt).toBeGreaterThan(0);
    expect(notifyAt).toBeGreaterThan(placedAt);
    expect(isolatedReturn).toBeGreaterThan(notifyAt);
    expect(text).toMatch(/withOrderIdempotencyLock/);
    expect(text).toMatch(/bildirim başlatılamadı/);
  });

  it("returns ok:true before vendor notify finishes", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const notify = vi.fn().mockImplementation(() => gate);
    const result = await finishPlacedOrder({ id: "order-fast", total: 220 }, notify);
    expect(result).toEqual({ ok: true, id: "order-fast", total: 220 });
    expect(notify).toHaveBeenCalledWith("order-fast");
    release();
    await gate;
  });

  it("keeps the isolate alive with request.waitUntil when the runtime provides it", async () => {
    const waitUntil = vi.fn();
    vi.mocked(getRequest).mockReturnValueOnce({ waitUntil } as never);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const notify = vi.fn().mockImplementation(() => gate);
    const result = await finishPlacedOrder({ id: "order-wait", total: 90 }, notify);
    expect(result).toEqual({ ok: true, id: "order-wait", total: 90 });
    expect(notify).toHaveBeenCalledWith("order-wait");
    expect(waitUntil).toHaveBeenCalledTimes(1);
    expect(waitUntil.mock.calls[0]?.[0]).toBeInstanceOf(Promise);
    release();
    await gate;
  });

  it("returns ok:true when order is placed and vendor notify succeeds", async () => {
    const notify = vi.fn().mockResolvedValue(undefined);
    await expect(finishPlacedOrder({ id: "order-ok", total: 220 }, notify)).resolves.toEqual({
      ok: true,
      id: "order-ok",
      total: 220,
    });
    expect(notify).toHaveBeenCalledWith("order-ok");
  });

  it("returns ok:true when order is placed but email notify throws", async () => {
    const notify = vi.fn().mockRejectedValue(new Error("e-posta gönderilemedi"));
    await expect(finishPlacedOrder({ id: "order-mail", total: 80 }, notify)).resolves.toEqual({
      ok: true,
      id: "order-mail",
      total: 80,
    });
    expect(notify).toHaveBeenCalledWith("order-mail");
  });

  it("returns ok:true when order is placed but in-app notify throws", async () => {
    const notify = vi.fn().mockRejectedValue(new Error("in-app bildirim başarısız"));
    await expect(finishPlacedOrder({ id: "order-app", total: 50 }, notify)).resolves.toEqual({
      ok: true,
      id: "order-app",
      total: 50,
    });
    expect(notify).toHaveBeenCalledWith("order-app");
  });

  it("yeni sipariş işletmeye yalnız WhatsApp'tan bildiriliyor; veriler veritabanından", () => {
    const text = readFileSync(join(ROOT, "src/lib/order-vendor-alert.server.ts"), "utf8");
    expect(text).toMatch(/from\("orders"\)/);
    expect(text).toMatch(/from\("restaurants"\)/);
    expect(text).toContain("if (!restaurant || !restaurant.whatsapp_order_alerts) return;");
    expect(text).toContain("WHATSAPP_TEMPLATES.vendorNewOrder");
    expect(text).toMatch(/continueAfterResponse/);
    expect(text).not.toMatch(/await notify\(/);
    // Telefon bildirimi, e-posta ve uygulama içi bildirim kaldırıldı.
    expect(text).not.toMatch(/sendLovableEmail|sendPushToUserIds|order_vendor_alerts/);
  });

  it("inserts in-app alerts in the same transaction as orders and publishes realtime", () => {
    const sql = readFileSync(
      join(ROOT, "supabase/migrations/20260827020000_order_vendor_alerts_realtime_trigger.sql"),
      "utf8",
    );
    expect(sql).toMatch(/CREATE TRIGGER order_vendor_alerts_on_order_insert/);
    expect(sql).toMatch(/AFTER INSERT ON public\.orders/);
    expect(sql).toMatch(/ON CONFLICT \(order_id, channel\) DO NOTHING/);
    expect(sql).toMatch(
      /ALTER PUBLICATION supabase_realtime ADD TABLE public\.order_vendor_alerts/,
    );
    expect(sql).toMatch(/REPLICA IDENTITY FULL/);
    expect(sql).toMatch(
      /GRANT SELECT, UPDATE \(read_at\) ON TABLE public\.order_vendor_alerts TO authenticated/,
    );
    expect(sql).not.toMatch(/GRANT INSERT/);
    expect(sql).not.toMatch(/TO anon;/);
    expect(sql).not.toMatch(/DISABLE ROW LEVEL SECURITY/);
  });

  it("işletme paneli yeni siparişi siparişler tablosundan canlı alıyor", () => {
    const text = readFileSync(join(ROOT, "src/routes/vendor.dashboard.tsx"), "utf8");
    expect(text).toMatch(/event: "INSERT"/);
    expect(text).toMatch(/table: "orders"/);
    expect(text).toMatch(/filter: `restaurant_id=eq\.\$\{restaurantId\}`/);
    expect(text).not.toMatch(/order_vendor_alerts|showNativeNotification/);
  });
});
