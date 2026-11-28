import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (canlı, gerçek cihaz testi): aynı test cihazında art arda farklı
 * hesaplarla (ör. Apple test hesapları) giriş yapılınca Firebase bazen AYNI
 * FCM jetonunu tekrar veriyor. `fcm_tokens.token` tekil olduğu için
 * `saveFcmToken`'ın upsert'i var olan satırı güncellemeye çalışıyordu; o
 * satır ÖNCEKİ kullanıcıya aitse "yalnızca kendi satırını güncelleyebilir"
 * RLS kuralı isteği sessizce reddediyor, kullanıcı genel "Kayıt şu anda
 * yapılamadı" hatasını görüyordu (`app_errors`'ta doğrulandı). Aynı sınıf
 * hata `push_subscriptions`'ta (endpoint bazlı) zaten çözülmüştü; burada da
 * jetonun eski sahibi upsert'ten ÖNCE service-role ile temizlenmeli.
 */
describe("saveFcmToken: aynı jetonun önceki sahibi upsert'ten önce temizleniyor", () => {
  const push = read("src/lib/push.functions.ts");

  it("upsert'ten önce, aynı token'a sahip BAŞKA bir kullanıcının satırı siliniyor", () => {
    const start = push.indexOf("export const saveFcmToken");
    const upsertIdx = push.indexOf('.from("fcm_tokens").upsert(', start);
    const body = push.slice(start, upsertIdx);
    expect(body).toContain('.from("fcm_tokens")');
    expect(body).toContain(".delete()");
    expect(body).toContain('.eq("token", data.token)');
    expect(body).toContain('.neq("user_id", context.userId)');
    // service-role (supabaseAdmin) kullanılmalı: normal kullanıcı RLS'i
    // başkasının satırını silemez.
    expect(body).toMatch(/supabaseAdmin[\s\S]*from\("fcm_tokens"\)[\s\S]*delete\(\)/);
  });

  it("aynı düzeltme push_subscriptions'ta (endpoint bazlı) zaten vardı — bozulmadı", () => {
    const start = push.indexOf("export const savePushSubscription");
    const end = push.indexOf("export const deletePushSubscription");
    const body = push.slice(start, end);
    expect(body).toContain('.eq("endpoint", data.endpoint)');
    expect(body).toContain('.neq("user_id", context.userId)');
  });
});
