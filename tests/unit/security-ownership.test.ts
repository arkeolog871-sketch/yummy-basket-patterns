import { describe, expect, it } from "vitest";
import { canReviewApplication, assertCanReviewApplication } from "@/lib/application-review";
import { errorRepeatUpdate } from "@/lib/error-dedupe";
import { codeRowBelongsTo, pendingCodeOwnedByOther } from "@/lib/phone-verification";

describe("başvuru incelemesi: kendi başvurusunu sonuçlandıramaz", () => {
  it("bölge yöneticisi kendi başvurusunu inceleyemez", () => {
    const input = { reviewerIsOwner: false, reviewerId: "u1", applicantUserId: "u1" };
    expect(canReviewApplication(input)).toBe(false);
    expect(() => assertCanReviewApplication(input)).toThrow();
  });
  it("bölge yöneticisi başkasının başvurusunu inceleyebilir", () => {
    expect(
      canReviewApplication({ reviewerIsOwner: false, reviewerId: "u1", applicantUserId: "u2" }),
    ).toBe(true);
  });
  it("ana hesap sahibi kapsam dışıdır", () => {
    expect(
      canReviewApplication({ reviewerIsOwner: true, reviewerId: "u1", applicantUserId: "u1" }),
    ).toBe(true);
  });
});

describe("hata bildirimi: girişsiz bildirim var olan kaydın içeriğini değiştiremez", () => {
  const now = "2026-12-10T15:00:00.000Z";
  it("tarayıcı bildirimi yalnız sayaç ve son görülmeyi ilerletir", () => {
    expect(
      errorRepeatUpdate({ source: "client", occurrences: 4, path: "/x", userAgent: "y", nowIso: now }),
    ).toEqual({ occurrences: 5, last_seen_at: now });
  });
  it("sunucu kaydı son sayfa ve tarayıcıyı güncelleyebilir", () => {
    expect(
      errorRepeatUpdate({ source: "server", occurrences: 1, path: "/x", userAgent: "y", nowIso: now }),
    ).toEqual({ occurrences: 2, last_seen_at: now, path: "/x", user_agent: "y" });
  });
});

describe("telefon kodu: kayıt yalnız isteyen hesaba aittir", () => {
  const nowMs = Date.parse("2026-12-10T15:00:00Z");
  const pending = { user_id: "a", code_hash: "h", expires_at: "2026-12-10T15:05:00Z" };
  it("başka hesap bekleyen kodu deneyemez", () => {
    expect(codeRowBelongsTo(pending, "b")).toBe(false);
    expect(codeRowBelongsTo(pending, "a")).toBe(true);
    expect(codeRowBelongsTo(null, "a")).toBe(false);
  });
  it("başka hesabın geçerli kodu varken yeni kod istenemez", () => {
    expect(pendingCodeOwnedByOther(pending, "b", nowMs)).toBe(true);
    expect(pendingCodeOwnedByOther(pending, "a", nowMs)).toBe(false);
  });
  it("süresi dolan ya da tüketilen kod numarayı tutmaz", () => {
    expect(
      pendingCodeOwnedByOther({ ...pending, expires_at: "2026-12-10T14:59:00Z" }, "b", nowMs),
    ).toBe(false);
    expect(pendingCodeOwnedByOther({ ...pending, code_hash: null }, "b", nowMs)).toBe(false);
    expect(pendingCodeOwnedByOther(null, "b", nowMs)).toBe(false);
  });
});
