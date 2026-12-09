import { createHmac, timingSafeEqual } from "crypto";
import type {
  DirectoryAudience,
  DirectoryCustomerInput,
  DirectoryEntry,
} from "./contact-directory";

const PAGE = 1000;

/** Supabase tek sorguda en fazla 1000 satır döner; tükenene kadar sayfalar. */
async function readAll<T>(
  query: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < 50; page += 1) {
    const { data, error } = await query(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export type ContactDirectoryData = {
  businesses: DirectoryEntry[];
  businessesWithoutMobile: string[];
  customers: DirectoryEntry[];
};

/** Rehberin verisi (yalnız sunucu; çağıran kurucu yetkisini denetler). */
export async function loadContactDirectory(): Promise<ContactDirectoryData> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

  const [restaurants, profiles, addresses, orders, roles, consents] = await Promise.all([
    readAll((from, to) =>
      db
        .from("restaurants")
        .select("name, contact_person, contact_phone, district, is_active")
        .order("name")
        .range(from, to),
    ),
    readAll((from, to) =>
      db.from("profiles").select("id, full_name, phone").order("id").range(from, to),
    ),
    readAll((from, to) =>
      db
        .from("addresses")
        .select("user_id, phone, recipient_name, is_default, updated_at")
        .order("updated_at", { ascending: false })
        .range(from, to),
    ),
    readAll((from, to) =>
      db
        .from("orders")
        .select("user_id, phone, recipient_name, created_at")
        .order("created_at", { ascending: false })
        .range(from, to),
    ),
    readAll((from, to) => db.from("user_roles").select("user_id, role").range(from, to)),
    // Ticari ileti izni: WhatsApp mesajı İYS'de "mesaj" kanalına (SMS ile
    // aynı) girer; en son verilen karar geçerlidir.
    readAll((from, to) =>
      db
        .from("communication_consents")
        .select("user_id, granted, created_at")
        .eq("channel", "sms")
        .order("created_at", { ascending: false })
        .range(from, to),
    ),
  ]);

  const { businessDirectory, customerDirectory } = await import("./contact-directory");
  const businesses = businessDirectory(restaurants);
  const businessPhones = new Set(businesses.entries.map((entry) => entry.phone));

  const firstBy = <T extends { user_id: string | null }>(rows: T[]) => {
    const map = new Map<string, T>();
    for (const row of rows) {
      if (row.user_id && !map.has(row.user_id)) map.set(row.user_id, row);
    }
    return map;
  };
  // Varsayılan adres önce, sonra en yeni.
  const sortedAddresses = [...addresses].sort(
    (a, b) => Number(b.is_default) - Number(a.is_default),
  );
  const addressBy = firstBy(sortedAddresses);
  const orderBy = firstBy(orders);
  const consentBy = firstBy(consents);
  const rolesBy = new Map<string, string[]>();
  for (const row of roles) {
    rolesBy.set(row.user_id, [...(rolesBy.get(row.user_id) ?? []), String(row.role)]);
  }

  const customerRows: DirectoryCustomerInput[] = profiles.map((profile) => {
    const address = addressBy.get(profile.id);
    const order = orderBy.get(profile.id);
    return {
      userId: profile.id,
      name: profile.full_name?.trim() || address?.recipient_name || order?.recipient_name || null,
      phones: [profile.phone, address?.phone, order?.phone],
      roles: rolesBy.get(profile.id) ?? [],
      marketingConsent: consentBy.get(profile.id)?.granted ?? null,
      ordered: orderBy.has(profile.id),
    };
  });

  return {
    businesses: businesses.entries,
    businessesWithoutMobile: businesses.withoutMobile,
    customers: customerDirectory(customerRows, businessPhones),
  };
}

// ------------------------------------------------------------------ indirme bağlantısı
//
// Android uygulamasının WebView'i dosya indirmiyor (DownloadListener yok).
// Uygulamada düğme, kısa ömürlü imzalı bir bağlantıyı telefonun tarayıcısında
// açar; tarayıcı dosyayı indirir. Bağlantı 10 dakika geçerli, kurucunun
// kimliğine bağlı ve indirme anında kurucu rolü yeniden denetlenir.

export type DirectoryFormat = "vcf" | "csv";

export type DirectoryTokenPayload = {
  u: string;
  a: DirectoryAudience;
  f: DirectoryFormat;
  c: boolean;
  e: number;
};

export const DIRECTORY_TOKEN_TTL_MS = 10 * 60_000;

function tokenKey(): Buffer {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!secret) throw new Error("İndirme bağlantısı hazırlanamadı.");
  return createHmac("sha256", secret).update("contact-directory-download:v1").digest();
}

function sign(body: string, key: Buffer): string {
  return createHmac("sha256", key).update(body).digest("base64url");
}

export function signDirectoryToken(
  payload: Omit<DirectoryTokenPayload, "e">,
  now = Date.now(),
  key = tokenKey(),
): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, e: now + DIRECTORY_TOKEN_TTL_MS }),
  ).toString("base64url");
  return `${body}.${sign(body, key)}`;
}

export function verifyDirectoryToken(
  token: string,
  now = Date.now(),
  key = tokenKey(),
): DirectoryTokenPayload | null {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(body, key));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as DirectoryTokenPayload;
    if (typeof payload.u !== "string" || typeof payload.e !== "number" || payload.e < now)
      return null;
    if (payload.a !== "businesses" && payload.a !== "customers") return null;
    if (payload.f !== "vcf" && payload.f !== "csv") return null;
    return { u: payload.u, a: payload.a, f: payload.f, c: payload.c === true, e: payload.e };
  } catch {
    return null;
  }
}
