import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (canlı, gerçek Android cihaz testi): "Apple ile devam et" düğmesi
 * Android uygulamasında da görünüyordu — oysa Apple'ın Android için native
 * bir giriş SDK'sı yok ve tarayıcı tabanlı akış güvenilir uygulamaya
 * dönemiyor; düğme Android'de kasıtlı olarak gizlenmesi gerekiyordu.
 *
 * Kök neden: görünürlük `nativeOAuthBridge()` ile hesaplanıyordu — bu,
 * Google Credential Manager köprüsünün (`openOAuth` metodu) var olup
 * olmadığına bakan DAR kapsamlı bir kontrol. Bu metodu henüz içermeyen bir
 * Android kurulumunda köprü `window.SilvanNative` olarak var olsa bile
 * `nativeOAuthBridge()` null dönüyor, bayrak yanlışlıkla false kalıyor ve
 * Apple düğmesi Android'de de çiziliyordu. Doğru kontrol, genel "Android
 * sarmalayıcısının içinde miyiz" sorusu (yalnızca `window.SilvanNative`'in
 * varlığına bakan `isAndroidNativeShell`).
 */
describe("Apple düğmesi: Android uygulamasında görünürlük doğru köprüyle kontrol ediliyor", () => {
  const authPage = read("src/routes/auth.tsx");

  it("görünürlük artık genel native-kabuk kontrolüyle (isAndroidNativeShell) hesaplanıyor", () => {
    expect(authPage).toContain('from "@/lib/native-shell"');
    expect(authPage).toContain("isAndroidNativeShell");
    expect(authPage).toContain("setIsAndroidNativeApp(isAndroidNativeShell());");
  });

  it("artık Google'a özel, dar kapsamlı nativeOAuthBridge() köprüsüne bağlı değil", () => {
    expect(authPage).not.toContain("setIsAndroidNativeApp(Boolean(nativeOAuthBridge()));");
  });

  it("Apple düğmesi hâlâ isAndroidNativeApp true iken gizleniyor", () => {
    expect(authPage).toContain("{isAndroidNativeApp ? null : (");
  });
});
