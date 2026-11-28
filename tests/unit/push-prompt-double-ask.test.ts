import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI (canlı, gerçek cihaz testi): kayıt kapısındaki "İzinler" ekranı
 * (OnboardingPermissions) ile kayan bildirim kartı (PushPermissionPrompt)
 * AYNI ANDA ekrana geliyordu — ikisi de /auth sayfasında, aynı izni iki ayrı
 * karttan soruyordu. Kayan kart her zaman mı gösterilsin anahtarı değil,
 * ROTA'ya bakılarak çözülür: /auth'ta kayan kart hiç açılmaz, zaten orada
 * aynı isteği OnboardingPermissions soruyor.
 */
describe("bildirim izni: /auth'ta çift soru sorulmuyor", () => {
  const prompt = read("src/components/notifications/PushPermissionPrompt.tsx");
  const onboarding = read("src/components/auth/OnboardingPermissions.tsx");

  it("kayan kart, /auth sayfasındayken hiç açılmıyor", () => {
    expect(prompt).toContain('from "@tanstack/react-router"');
    expect(prompt).toContain("useRouterState");
    expect(prompt).toMatch(/if \(!user \|\| pathname === "\/auth"\) \{/);
    expect(prompt).toContain("}, [user, checkStatus, web.status, pathname]);");
  });

  it("izinler ekranında karta hiç dokunulmadan 'Devam et' basılırsa karar 'reddedildi' olarak işaretlenir (anasayfada hemen tekrar sorulmasın)", () => {
    const start = onboarding.indexOf("onClick={() => {");
    const body = onboarding.slice(start, onboarding.indexOf("}}", start));
    expect(body).toContain('notifStatus === "idle"');
    expect(body).toContain('writePushPromptState(user.id, "declined")');
  });
});
