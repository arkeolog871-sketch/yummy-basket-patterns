import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { signupErrorMessage } from "@/lib/auth-error";
import { humanizeOAuthError as humanizeGoogle } from "@/lib/google-oauth";
import { humanizeOAuthError as humanizeApple } from "@/lib/apple-oauth";
import { writeOwnProfile } from "@/lib/own-profile-write";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("profil yazma: upsert yetki hatası", () => {
  it("kullanıcı yetkisiyle profil yazan hiçbir yerde upsert kalmadı", () => {
    for (const path of ["src/lib/profile.functions.ts", "src/lib/social-profile.ts"]) {
      const source = read(path);
      expect(source, path).not.toMatch(/from\("profiles"\)\s*\.upsert\(/);
      expect(source, path).toContain("writeOwnProfile(");
    }
  });

  function fakeClient(updatedRows: unknown[]) {
    const calls: string[] = [];
    const builder = {
      update: vi.fn((fields: unknown) => {
        calls.push(`update ${JSON.stringify(fields)}`);
        return builder;
      }),
      eq: vi.fn((column: string, value: string) => {
        calls.push(`eq ${column}=${value}`);
        return builder;
      }),
      select: vi.fn(async () => ({ data: updatedRows, error: null })),
      insert: vi.fn(async (row: unknown) => {
        calls.push(`insert ${JSON.stringify(row)}`);
        return { error: null };
      }),
    };
    return { client: { from: () => builder } as never, calls };
  }

  it("satır varsa yalnız izinli sütunları günceller, id'ye dokunmaz", async () => {
    const { client, calls } = fakeClient([{ id: "u1" }]);
    await writeOwnProfile(client, "u1", { full_name: "Ahmet Yılmaz" });
    expect(calls).toEqual(['update {"full_name":"Ahmet Yılmaz"}', "eq id=u1"]);
  });

  it("satır yoksa ekler", async () => {
    const { client, calls } = fakeClient([]);
    await writeOwnProfile(client, "u2", { full_name: "Ayşe Kaya" });
    expect(calls.at(-1)).toBe('insert {"id":"u2","full_name":"Ayşe Kaya"}');
  });

  it("Apple'ın ilk girişte verdiği ad, kapıyı geçemeyecekse yazılmıyor", () => {
    const source = read("src/lib/social-profile.ts");
    expect(source).toContain("!checkFullName(fullName).ok");
  });
});

describe("kayıt ekranı hata mesajları", () => {
  it("bizim Türkçe mesajlarımız olduğu gibi gösteriliyor", () => {
    expect(signupErrorMessage(new Error("Telefon numarası en az 10 haneli olmalı."))).toBe(
      "Telefon numarası en az 10 haneli olmalı.",
    );
    expect(
      signupErrorMessage(new Error("Ad ve soyadınızı birlikte girin (ör. “Ahmet Yılmaz”).")),
    ).toContain("Ad ve soyadınızı birlikte girin");
  });

  it("Supabase'in İngilizce hataları Türkçeye çevriliyor, teknik metin gizleniyor", () => {
    expect(signupErrorMessage({ message: "User already registered" })).toContain("zaten bir hesap");
    expect(signupErrorMessage(new Error("permission denied for table profiles"))).toBe(
      "Kayıt tamamlanamadı.",
    );
  });

  it("form sunucuya gitmeden aynı kurallarla denetleniyor", () => {
    const auth = read("src/routes/auth.tsx");
    expect(auth).toContain("registerSchema.safeParse(input)");
    expect(auth).toContain("signupErrorMessage(error)");
  });

  it("şifreyle girişte e-posta kırpılıp küçük harfe çevriliyor", () => {
    expect(read("src/routes/auth.tsx")).toContain("email: email.trim().toLowerCase(),");
  });
});

describe("Google / Apple hata metinleri", () => {
  it("İngilizce 'User denied access' iptal olarak Türkçe gösteriliyor", () => {
    expect(humanizeGoogle("User denied access")).toBe("Google girişi iptal edildi.");
    expect(humanizeApple("User denied access")).toBe("Apple girişi iptal edildi.");
  });

  it("yönetici talimatı (Supabase ayarı) kullanıcıya gösterilmiyor", () => {
    for (const message of [
      "Unsupported provider: provider is not enabled",
      "Unacceptable audience in id_token",
    ]) {
      expect(humanizeGoogle(message)).not.toMatch(/Supabase|izin listesi|Client ID/);
      expect(humanizeApple(message)).not.toMatch(/Supabase|izin listesi|Client ID/);
    }
  });

  it("tanınmayan İngilizce metin yerine Türkçe genel mesaj; Türkçe mesaj korunuyor", () => {
    expect(humanizeGoogle("Database error saving new user")).toMatch(
      /^Google girişi tamamlanamadı/,
    );
    expect(humanizeGoogle("Google girişi başlatılamadı.")).toBe("Google girişi başlatılamadı.");
    expect(humanizeApple("Something went wrong")).toMatch(/^Apple girişi tamamlanamadı/);
  });
});
