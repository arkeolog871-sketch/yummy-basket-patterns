import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildAuthTemplatePayload,
  isPhoneVerifiedFor,
  isRestaurantPhoneVerified,
  maskPhoneForDisplay,
  PHONE_VERIFICATION_TEMPLATE,
} from "@/lib/phone-verification";

// ---------------------------------------------------------------- sahte veritabanı

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const sent: Array<{ to: string; code: string }> = [];
let sendOk = true;

function query(table: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let op: "select" | "update" | "insert" | "upsert" | "delete" = "select";
  let payload: Row | null = null;
  let head = false;
  let returning = false;
  let limitTo: number | null = null;
  const rows = () => (tables[table] ??= []);
  const matching = () => rows().filter((row) => filters.every((filter) => filter(row)));
  const run = () => {
    if (op === "insert") {
      const row = payload!;
      const duplicate = rows().some(
        (existing) => existing["phone"] === row["phone"] && existing["user_id"] === row["user_id"],
      );
      if (table === "verified_phones" && duplicate) {
        return { data: null, error: { code: "23505", message: "duplicate" } };
      }
      rows().push({ id: crypto.randomUUID(), ...row });
      return { data: null, error: null };
    }
    if (op === "upsert") {
      const existing = rows().find((row) => row["phone"] === payload!["phone"]);
      if (existing) Object.assign(existing, payload);
      else rows().push({ ...payload });
      return { data: null, error: null };
    }
    if (op === "update") {
      const hit = matching();
      for (const row of hit) Object.assign(row, payload);
      return { data: returning ? hit.map((row) => ({ ...row })) : null, error: null };
    }
    if (op === "delete") {
      tables[table] = rows().filter((row) => !filters.every((filter) => filter(row)));
      return { data: null, error: null };
    }
    let hit = matching();
    if (limitTo != null) hit = hit.slice(0, limitTo);
    return head
      ? { data: null, count: hit.length, error: null }
      : { data: hit.map((row) => ({ ...row })), error: null };
  };
  const builder = {
    select(_columns?: string, options?: { count?: string; head?: boolean }) {
      if (op === "update") returning = true;
      head = Boolean(options?.head);
      return builder;
    },
    insert(row: Row) {
      op = "insert";
      payload = row;
      return builder;
    },
    upsert(row: Row) {
      op = "upsert";
      payload = row;
      return builder;
    },
    update(row: Row) {
      op = "update";
      payload = row;
      return builder;
    },
    delete() {
      op = "delete";
      return builder;
    },
    eq(column: string, value: unknown) {
      filters.push((row) => row[column] === value);
      return builder;
    },
    neq(column: string, value: unknown) {
      filters.push((row) => row[column] !== value);
      return builder;
    },
    gte(column: string, value: string) {
      filters.push((row) => typeof row[column] === "string" && (row[column] as string) >= value);
      return builder;
    },
    is(column: string, value: null) {
      filters.push((row) => (row[column] ?? null) === value);
      return builder;
    },
    or(expression: string) {
      const userId = /user_id\.eq\.([^,]+)/.exec(expression)?.[1];
      filters.push((row) => row["user_id"] === userId || row["user_id"] == null);
      return builder;
    },
    limit(count: number) {
      limitTo = count;
      return builder;
    },
    async maybeSingle() {
      const result = run();
      const data = Array.isArray(result.data) ? (result.data[0] ?? null) : null;
      return { data, error: null };
    },
    then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
      return Promise.resolve(run()).then(resolve, reject);
    },
  };
  return builder;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => query(table) },
}));
// Doğrulama mantığı hat açıkken sınanır; canlıda 0850 hattı pasif
// (PLATFORM_WHATSAPP_ACTIVE = false) ve doğrulama hiç istenmez (ayrı test).
vi.mock("@/lib/whatsapp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whatsapp")>()),
  PLATFORM_WHATSAPP_ACTIVE: true,
}));
vi.mock("@/lib/whatsapp.server", () => ({
  whatsappConfigured: () => true,
  sendPhoneVerificationCode: async (to: string, code: string) => {
    sent.push({ to, code });
    return sendOk ? { ok: true } : { ok: false, code: 131026, message: "undeliverable" };
  },
}));

const server = await import("@/lib/phone-verification.server");

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PHONE = "905321234567";

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key];
  tables["site_settings"] = [{ id: "global", phone_verification_required: true }];
  sent.length = 0;
  sendOk = true;
  server.clearPhoneVerificationRequiredCache();
});

// ---------------------------------------------------------------- saf yardımcılar

describe("doğrulama şablonu", () => {
  it("kodu hem gövdeye hem 'Kodu kopyala' düğmesine verir", () => {
    const payload = buildAuthTemplatePayload(PHONE, "123456");
    expect(payload.template.name).toBe(PHONE_VERIFICATION_TEMPLATE);
    expect(payload.template.language.code).toBe("tr");
    expect(payload.template.components).toEqual([
      { type: "body", parameters: [{ type: "text", text: "123456" }] },
      {
        type: "button",
        sub_type: "url",
        index: "0",
        parameters: [{ type: "text", text: "123456" }],
      },
    ]);
  });
});

describe("doğrulanmış numara kuralları", () => {
  it("numara kullanıcıya ya da kurucunun elle onayına bağlı olmalı", () => {
    expect(isPhoneVerifiedFor([{ phone: PHONE, user_id: USER }], PHONE, USER)).toBe(true);
    expect(isPhoneVerifiedFor([{ phone: PHONE, user_id: OTHER }], PHONE, USER)).toBe(false);
    expect(isPhoneVerifiedFor([{ phone: PHONE, user_id: null }], PHONE, USER)).toBe(true);
  });
  it("işletme telefonu değişince doğrulama geçersiz olur", () => {
    expect(isRestaurantPhoneVerified(PHONE, PHONE)).toBe(true);
    expect(isRestaurantPhoneVerified(PHONE, "905329998877")).toBe(false);
    expect(isRestaurantPhoneVerified(null, PHONE)).toBe(false);
  });
  it("numarayı maskeler", () => {
    expect(maskPhoneForDisplay(PHONE)).toBe("0532 *** 45 67");
  });
  it("kod özeti kullanıcıya bağlı: başkasının kodu işe yaramaz", () => {
    expect(server.hashPhoneCode(PHONE, USER, "123456")).not.toBe(
      server.hashPhoneCode(PHONE, OTHER, "123456"),
    );
  });
  it("yalnız cep numarası kabul edilir", () => {
    expect(server.requireMobilePhone("0532 123 45 67")).toBe(PHONE);
    expect(() => server.requireMobilePhone("0488 123 45 67")).toThrow(/cep telefonu/);
  });
});

// ---------------------------------------------------------------- akış

describe("kod gönderme ve doğrulama", () => {
  it("doğru kod numarayı kullanıcıya bağlar ve tek kullanımlıktır", async () => {
    await server.sendPhoneCode({ userId: USER, phone: "0532 123 45 67" });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(PHONE);
    expect(tables["phone_verification_codes"]![0]!["code_hash"]).not.toContain(sent[0]!.code);

    await server.verifyPhoneCode({ userId: USER, phone: PHONE, code: sent[0]!.code });
    expect(await server.isPhoneVerifiedForUser(USER, PHONE)).toBe(true);
    await expect(
      server.verifyPhoneCode({ userId: USER, phone: PHONE, code: sent[0]!.code }),
    ).rejects.toThrow(/hatalı veya süresi dolmuş/);
  });

  it("başka kullanıcı aynı kodla doğrulayamaz", async () => {
    await server.sendPhoneCode({ userId: USER, phone: PHONE });
    await expect(
      server.verifyPhoneCode({ userId: OTHER, phone: PHONE, code: sent[0]!.code }),
    ).rejects.toThrow();
    expect(await server.isPhoneVerifiedForUser(OTHER, PHONE)).toBe(false);
  });

  it("5 hatalı denemede kilitlenir", async () => {
    await server.sendPhoneCode({ userId: USER, phone: PHONE });
    const wrong = sent[0]!.code === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(
        server.verifyPhoneCode({ userId: USER, phone: PHONE, code: wrong }),
      ).rejects.toThrow(/hatalı/);
    }
    await expect(
      server.verifyPhoneCode({ userId: USER, phone: PHONE, code: wrong }),
    ).rejects.toThrow(/Çok fazla hatalı deneme/);
    await expect(
      server.verifyPhoneCode({ userId: USER, phone: PHONE, code: sent[0]!.code }),
    ).rejects.toThrow(/Çok fazla hatalı deneme/);
  });

  it("60 saniye dolmadan yeni kod gönderilmez", async () => {
    await server.sendPhoneCode({ userId: USER, phone: PHONE });
    await expect(server.sendPhoneCode({ userId: USER, phone: PHONE })).rejects.toThrow(/bekleyin/);
    expect(sent).toHaveLength(1);
  });

  it("WhatsApp iletmezse kod kullanılamaz", async () => {
    sendOk = false;
    await expect(server.sendPhoneCode({ userId: USER, phone: PHONE })).rejects.toThrow(
      /gönderilemedi/,
    );
    expect(tables["phone_verification_codes"]![0]!["code_hash"]).toBeNull();
  });
});

describe("zorunluluk", () => {
  it("anahtar kapalıyken sipariş engellenmez", async () => {
    tables["site_settings"] = [{ id: "global", phone_verification_required: false }];
    server.clearPhoneVerificationRequiredCache();
    await expect(server.assertOrderPhoneVerified(USER, PHONE)).resolves.toBeUndefined();
  });

  it("açıkken doğrulanmamış numarayla sipariş verilemez, doğrulayınca verilir", async () => {
    await expect(server.assertOrderPhoneVerified(USER, PHONE)).rejects.toThrow(/doğrulayın/);
    await server.rememberVerifiedPhone({ phone: PHONE, userId: USER, method: "whatsapp" });
    await expect(server.assertOrderPhoneVerified(USER, "0532 123 45 67")).resolves.toBeUndefined();
  });

  it("kurucunun elle doğruladığı numara herkes için geçerli", async () => {
    await server.rememberVerifiedPhone({ phone: PHONE, userId: null, method: "manual" });
    await expect(server.assertOrderPhoneVerified(OTHER, PHONE)).resolves.toBeUndefined();
  });

  it("sabit hatla sipariş verilemez", async () => {
    await expect(server.assertOrderPhoneVerified(USER, "0488 123 45 67")).rejects.toThrow(
      /cep telefonu/,
    );
  });

  it("işletme paneli telefon doğrulanınca açılır, numara değişince kapanır", async () => {
    tables["restaurants"] = [
      { id: "r1", contact_phone: "0532 123 45 67", phone_verified_number: null },
    ];
    await expect(server.assertRestaurantPhoneVerified("r1")).rejects.toThrow(/İşletme panelini/);
    await server.markRestaurantPhoneVerified("r1", PHONE);
    await expect(server.assertRestaurantPhoneVerified("r1")).resolves.toBeUndefined();
    tables["restaurants"]![0]!["contact_phone"] = "0533 000 00 00";
    await expect(server.assertRestaurantPhoneVerified("r1")).rejects.toThrow(/İşletme panelini/);
  });
});

// ---------------------------------------------------------------- bağlantılar

const read = (path: string) => readFileSync(path, "utf8");

describe("zorunluluğun bağlandığı yerler", () => {
  it("sipariş, sipariş kaydından önce telefonu denetler ve istemciye kod döner", () => {
    const source = read("src/lib/orders.functions.ts");
    expect(source.indexOf("assertOrderPhoneVerified(userId, data.phone)")).toBeGreaterThan(-1);
    expect(source.indexOf("assertOrderPhoneVerified(userId, data.phone)")).toBeLessThan(
      source.indexOf('rpc("place_customer_order"'),
    );
    expect(source).toContain("PHONE_VERIFICATION_REQUIRED_CODE");
  });

  it("işletme yetkisi telefon doğrulamasını içerir; doğrulama ekranı istisna", () => {
    const vendor = read("src/lib/vendor.server.ts");
    expect(vendor).toContain("assertRestaurantPhoneVerified(restaurantId)");
    const functions = read("src/lib/phone-verification.functions.ts");
    expect(functions.match(/allowUnverifiedPhone: true/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it("başvuru telefon doğrulanmadan kaydedilmez", () => {
    const source = read("src/lib/business-applications.functions.ts");
    expect(source.indexOf("assertApplicationPhoneVerified(")).toBeLessThan(
      source.indexOf('from("business_applications").insert'),
    );
  });

  it("ödeme, başvuru ve işletme paneli doğrulama ekranını gösterir", () => {
    expect(read("src/routes/odeme.tsx")).toContain("PhoneVerificationDialog");
    expect(read("src/routes/isletme-basvuru.tsx")).toContain("PhoneVerificationDialog");
    expect(read("src/routes/vendor.dashboard.tsx")).toContain("<VendorPhoneGate");
  });

  it("kod gelen kutusuna düz metin yazılmaz", () => {
    const source = read("src/lib/whatsapp.server.ts");
    const fn = source.slice(source.indexOf("export async function sendPhoneVerificationCode"));
    expect(fn.slice(0, fn.indexOf("\n}\n"))).toContain("kod gizli");
  });
});
