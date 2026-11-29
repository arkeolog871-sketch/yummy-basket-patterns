import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_STORE_URL,
  androidOpenAppUrl,
  detectMobilePlatform,
  PLAY_STORE_URL,
  sharedBusinessPath,
  storeUrlFor,
} from "@/lib/app-links";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Kullanıcı isteği: paylaşılan bağlantıya tıklayan kişide uygulama yüklüyse
 * doğrudan paylaşılan işletme sayfası açılsın; yüklü değilse cihazına göre
 * Google Play'e ya da App Store'daki Silvan Cebimde'ye gitsin.
 */
describe("paylaşılan bağlantıdan uygulamaya", () => {
  it("paylaşım bağlantısı ve dışarıdan gelen eski bağlantı tetikler, site içi gezinti tetiklemez", () => {
    const origin = "https://uygulamamcebimde.online";
    const path = "/restoran/kahve-diyari";
    expect(sharedBusinessPath(path, "?v=mx1i5kkk", `${origin}/`, origin)).toBe(path);
    // Özellikten önce paylaşılan (etiketsiz) bağlantı, WhatsApp'tan: referrer boş.
    expect(sharedBusinessPath(path, "", "", origin)).toBe(path);
    expect(sharedBusinessPath(path, "", "https://l.instagram.com/", origin)).toBe(path);
    // Sitenin içinden gelen: yönlendirilmez.
    expect(sharedBusinessPath(path, "", `${origin}/restoranlar`, origin)).toBeNull();
    expect(sharedBusinessPath("/", "?v=1")).toBeNull();
    expect(sharedBusinessPath("/restoran/../kurucu", "?v=1")).toBeNull();
  });

  it("cihaz ayrımı: Android, iPhone, iPad (Mac gibi tanıtan), masaüstü", () => {
    expect(detectMobilePlatform("Mozilla/5.0 (Linux; Android 14; Pixel 7)")).toBe("android");
    expect(detectMobilePlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe(
      "ios",
    );
    expect(detectMobilePlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("ios");
    expect(detectMobilePlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBeNull();
    expect(detectMobilePlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBeNull();
  });

  it("Android: uygulama yüklüyse işletme sayfası, değilse Google Play (tek intent adresi)", () => {
    const url = androidOpenAppUrl("/restoran/kahve-diyari");
    // Yayındaki uygulama yalnızca /auth adreslerini yakalıyor; giriş sayfası
    // redirect ile işletme sayfasına geçer.
    expect(
      url.startsWith(
        "intent://uygulamamcebimde.online/auth?redirect=%2Frestoran%2Fkahve-diyari#Intent;",
      ),
    ).toBe(true);
    expect(url).toContain("scheme=https;");
    expect(url).toContain("package=online.uygulamamcebimde.app;");
    expect(url).toContain(`S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`);
    expect(storeUrlFor("android", "/restoran/x")).toBe(androidOpenAppUrl("/restoran/x"));
  });

  it("iPhone: App Store'daki Silvan Cebimde", () => {
    expect(storeUrlFor("ios", "/restoran/x")).toBe(APP_STORE_URL);
    expect(APP_STORE_URL).toBe("https://apps.apple.com/tr/app/silvan-cebimde/id6809810925");
  });

  it("Android uygulaması /auth adresini gerçekten yakalıyor (intent hedefi bozulmasın)", () => {
    const manifest = read("android-wrapper/app/src/main/AndroidManifest.xml");
    expect(manifest).toMatch(
      /android:host="uygulamamcebimde\.online"\s+android:pathPrefix="\/auth"/,
    );
    const activity = read(
      "android-wrapper/app/src/main/java/online/uygulamamcebimde/app/MainActivity.java",
    );
    expect(activity).toContain(
      'if (path != null && path.startsWith("/auth")) return uri.toString();',
    );
  });

  it("uygulamanın içinde, aynı oturumda ikinci kez ve kayıt duvarından önce doğru davranır", () => {
    const prompt = read("src/components/app/OpenInAppPrompt.tsx");
    expect(prompt).toContain("isNativeShell()");
    expect(prompt).toContain("if (alreadyTried(found.path)) return;");
    expect(prompt).toContain("if (initial.current === undefined) initial.current = readTarget();");
    expect(read("src/routes/__root.tsx")).toContain("<OpenInAppPrompt />");
    expect(read("src/lib/post-login-intent.ts")).toContain("restoran");
  });
});

/**
 * iOS (1.3): uygulama yüklüyse paylaşılan işletme bağlantısı doğrudan
 * uygulamada, o işletmenin sayfasında açılsın (Universal Links).
 */
describe("iOS Universal Links", () => {
  it("sitedeki apple-app-site-association yalnızca işletme sayfalarını uygulamaya veriyor", () => {
    const aasa = JSON.parse(read("public/.well-known/apple-app-site-association")) as {
      applinks: { details: { appIDs: string[]; components: { "/": string }[] }[] };
    };
    const detail = aasa.applinks.details[0]!;
    expect(detail.appIDs).toEqual(["YP8PRJ4Q6M.online.uygulamamcebimde.app"]);
    expect(detail.components.map((c) => c["/"])).toEqual(["/restoran/*"]);
    // Giriş/OAuth dönüşü (/auth) tarayıcıda kalmalı.
    expect(JSON.stringify(aasa)).not.toContain('"/auth');
    expect(read("public/_headers")).toMatch(
      /\/\.well-known\/apple-app-site-association\n\s+Content-Type: application\/json/,
    );
  });

  it("uygulama ilişkili alan adını bildiriyor ve gelen bağlantıyı web görünümünde açıyor", () => {
    expect(read("ios/App/App/App.entitlements")).toContain(
      "<string>applinks:uygulamamcebimde.online</string>",
    );
    const scene = read("ios/App/App/SceneDelegate.swift");
    expect(scene).toContain("connectionOptions.userActivities");
    expect(scene).toContain("func scene(_ scene: UIScene, continue userActivity: NSUserActivity)");
    expect(scene).toContain('url.path.hasPrefix("/restoran/")');
    expect(scene).toContain("webView.load(URLRequest(url: url))");
    // YAŞANDI: Swift blok yorumları iç içe geçer; açıklamadaki "/restoran/*"
    // yeni bir yorum açıp derlemeyi bozdu ("Unterminated '/*' comment").
    expect(scene).not.toContain("/*");
  });
});
