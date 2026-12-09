import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildCsv,
  buildVcf,
  businessDirectory,
  customerDirectory,
  directoryPhone,
} from "@/lib/contact-directory";
import { PLATFORM_WHATSAPP_ACTIVE } from "@/lib/whatsapp";
import { FOUNDER_SECTIONS } from "@/lib/founder-nav";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("0850 WhatsApp hattı pasif", () => {
  it("anahtar kapalı; gönderim, web kancası ve doğrulama ona bağlı", () => {
    expect(PLATFORM_WHATSAPP_ACTIVE).toBe(false);
    const server = read("src/lib/whatsapp.server.ts");
    expect(server).toContain("return PLATFORM_WHATSAPP_ACTIVE && whatsappAccessToken() !== null;");
    expect(server).toMatch(/if \(!PLATFORM_WHATSAPP_ACTIVE\)\s*return \{ ok: false/);
    const hook = read("src/routes/api/public/whatsapp.webhook.ts");
    expect(hook).toContain(
      "if (!PLATFORM_WHATSAPP_ACTIVE) return json(200, { ok: true, ignored: true });",
    );
    expect(read("src/lib/phone-verification.server.ts")).toContain(
      "if (!PLATFORM_WHATSAPP_ACTIVE) return false;",
    );
  });

  it("hat pasifken Meta'ya istek gitmez ve gönderim atlanır", async () => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { whatsappConfigured, sendWhatsAppText } = await import("@/lib/whatsapp.server");
    expect(whatsappConfigured()).toBe(false);
    const result = await sendWhatsAppText({ to: "905321234567", body: "x", sentBy: "u" });
    expect(result.ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("0850 parçaları ekranlarda gizli", () => {
    expect(read("src/routes/vendor.dashboard.tsx")).toContain(
      "{PLATFORM_WHATSAPP_ACTIVE ? <VendorWhatsAppAlerts /> : null}",
    );
    expect(read("src/routes/kurucu.tsx")).toContain("{isOwner && PLATFORM_WHATSAPP_ACTIVE ? (");
    const orders = FOUNDER_SECTIONS.find((section) => section.id === "siparisler");
    expect(orders?.tabs.map((item) => item.id)).not.toContain("whatsapp");
  });
});

describe("Rehber: WhatsApp Business için numaralar", () => {
  it("yalnız cep numarası, +90 biçiminde", () => {
    expect(directoryPhone("0532 123 45 67")).toBe("+905321234567");
    expect(directoryPhone("5321234567")).toBe("+905321234567");
    expect(directoryPhone("+90 (532) 123 45 67")).toBe("+905321234567");
    expect(directoryPhone("0412 711 22 00")).toBeNull();
    expect(directoryPhone("54318818187")).toBeNull();
  });

  it("işletmeler: aktif ve cep numaralı, tekrarsız; sabit hatlılar ayrı", () => {
    const result = businessDirectory([
      {
        name: "Akgül piliç",
        contact_person: "Uğur",
        contact_phone: "5300147370",
        district: "Silvan",
        is_active: true,
      },
      {
        name: "Angora et market",
        contact_person: "Salih",
        contact_phone: "04127112200",
        district: "Silvan",
        is_active: true,
      },
      {
        name: "Kapalı",
        contact_person: null,
        contact_phone: "05321112233",
        district: null,
        is_active: false,
      },
      {
        name: "Aynı numara",
        contact_person: null,
        contact_phone: "0530 014 73 70",
        district: null,
        is_active: true,
      },
    ]);
    expect(result.entries).toEqual([
      expect.objectContaining({
        name: "Akgül piliç (Uğur)",
        phone: "+905300147370",
        organization: "Akgül piliç",
      }),
    ]);
    expect(result.withoutMobile).toEqual(["Angora et market"]);
  });

  it("müşteriler: işletme/yönetici hesapları ve işletme numaraları çıkar, izin süzülebilir", () => {
    const rows = [
      {
        userId: "1",
        name: "Ayşe",
        phones: [null, "05321112233"],
        roles: [],
        marketingConsent: true,
        ordered: true,
      },
      {
        userId: "2",
        name: "Esnaf",
        phones: ["5300147370"],
        roles: ["vendor"],
        marketingConsent: null,
        ordered: false,
      },
      {
        userId: "3",
        name: "Mehmet",
        phones: ["5300147370"],
        roles: [],
        marketingConsent: null,
        ordered: false,
      },
      {
        userId: "4",
        name: "Ayşe 2",
        phones: ["+905321112233"],
        roles: [],
        marketingConsent: null,
        ordered: false,
      },
      {
        userId: "5",
        name: null,
        phones: ["0412 000 00 00"],
        roles: [],
        marketingConsent: null,
        ordered: false,
      },
      {
        userId: "6",
        name: "Zeynep",
        phones: ["5051234567"],
        roles: [],
        marketingConsent: false,
        ordered: false,
      },
    ];
    const businessPhones = new Set(["+905300147370"]);
    const all = customerDirectory(rows, businessPhones);
    expect(all.map((entry) => [entry.name, entry.phone, entry.marketingConsent])).toEqual([
      ["Ayşe", "+905321112233", true],
      ["Zeynep", "+905051234567", false],
    ]);
    expect(customerDirectory(rows, businessPhones, { onlyConsented: true })).toHaveLength(1);
  });

  it("vCard ve CSV dosyaları rehbere aktarılabilir", () => {
    const entries = [
      {
        name: "Ali; Veli",
        phone: "+905321112233",
        organization: null,
        note: "Silvan Cebimde müşterisi",
        marketingConsent: null,
      },
    ];
    const vcf = buildVcf(entries, "customers");
    expect(vcf).toContain(String.raw`FN:Ali\; Veli`);
    expect(vcf.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\n")).toBe(true);
    expect(vcf).toContain("TEL;TYPE=CELL:+905321112233");
    expect(vcf).toContain("CATEGORIES:Silvan Cebimde Müşteriler");
    const csv = buildCsv(entries, "customers");
    expect(csv.startsWith("﻿Name,")).toBe(true);
    expect(csv).toContain(
      '"Ali; Veli",,Mobile,+905321112233,Silvan Cebimde Müşteriler ::: * myContacts',
    );
    expect(csv).toContain("Bilinmiyor");
    // Excel formül enjeksiyonu engellenir.
    expect(buildCsv([{ ...entries[0]!, name: "=HYPERLINK(1)" }], "customers")).toContain(
      "'=HYPERLINK(1)",
    );
  });

  it("rehber yalnız kurucuya açık", () => {
    expect(read("src/lib/contact-directory.functions.ts")).toContain("await assertFounder(");
    const tab = FOUNDER_SECTIONS.flatMap((section) => section.tabs).find(
      (item) => item.id === "rehber",
    );
    expect(tab?.ownerOnly).toBe(true);
    expect(read("src/routes/kurucu.tsx")).toContain("<ContactDirectoryPanel />");
  });
});

describe("Rehber: uygulamada indirme (Android WebView dosya indirmez)", () => {
  it("imzalı bağlantı 10 dakika geçerli, değiştirilirse reddedilir", async () => {
    const { signDirectoryToken, verifyDirectoryToken, DIRECTORY_TOKEN_TTL_MS } =
      await import("@/lib/contact-directory.server");
    const key = Buffer.from("test-key");
    const now = 1_800_000_000_000;
    const token = signDirectoryToken({ u: "user-1", a: "customers", f: "vcf", c: true }, now, key);
    expect(verifyDirectoryToken(token, now + 1000, key)).toEqual({
      u: "user-1",
      a: "customers",
      f: "vcf",
      c: true,
      e: now + DIRECTORY_TOKEN_TTL_MS,
    });
    expect(verifyDirectoryToken(token, now + DIRECTORY_TOKEN_TTL_MS + 1, key)).toBeNull();
    expect(verifyDirectoryToken(token, now, Buffer.from("other-key"))).toBeNull();
    const [body, signature] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({ u: "attacker", a: "customers", f: "vcf", c: false, e: now + 60_000 }),
    ).toString("base64url");
    expect(verifyDirectoryToken(`${forged}.${signature}`, now, key)).toBeNull();
    expect(verifyDirectoryToken(`${body}`, now, key)).toBeNull();
  });

  it("indirme adresi kurucu rolünü yeniden denetler; uygulamada tarayıcıda açılır", () => {
    const route = read("src/routes/api/public/directory-file.ts");
    expect(route).toContain("verifyDirectoryToken(token)");
    expect(route).toContain("if (!(await isOwnerAccount(payload.u)))");
    expect(route).toContain('"cache-control": "no-store"');
    const fns = read("src/lib/contact-directory.functions.ts");
    expect(fns.slice(fns.indexOf("export const createDirectoryDownload"))).toContain(
      "await assertFounder(",
    );
    const panel = read("src/components/founder/ContactDirectoryPanel.tsx");
    // Uygulamanın kendi alan adı değil: Android uygulaması onu kendi içinde açardı.
    expect(panel).toContain(
      'const EXTERNAL_DOWNLOAD_ORIGIN = "https://silvancebimde.lovable.app";',
    );
    expect(panel).toContain("if (!isNativeShell()) {");
  });
});
