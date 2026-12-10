import { createHash, randomInt } from "crypto";
import { OTP_CODE_LENGTH, OTP_INVALID_MESSAGE, OTP_LOCK_MESSAGE, parseExactOtpCode } from "./otp";
import {
  evaluateCanVerify,
  hashesEqual,
  isGuardExpired,
  issuedGuardRow,
  nextAfterFailedAttempt,
  type GuardSnapshot,
} from "./otp-guard";
import { normalizePhone } from "./phone";
import {
  APPLICATION_PHONE_REQUIRED_MESSAGE,
  MAX_PHONE_CODES_PER_USER_PER_HOUR,
  PHONE_CODE_PENDING_FOR_OTHER_MESSAGE,
  PHONE_CODE_SEND_FAILED_MESSAGE,
  PHONE_NOT_MOBILE_MESSAGE,
  PHONE_VERIFICATION_REQUIRED_MESSAGE,
  PHONE_VERIFICATION_UNAVAILABLE_MESSAGE,
  VENDOR_PHONE_REQUIRED_MESSAGE,
  codeRowBelongsTo,
  isPhoneVerifiedFor,
  pendingCodeOwnedByOther,
  isRestaurantPhoneVerified,
} from "./phone-verification";

/**
 * WhatsApp telefon doğrulaması (yalnız sunucu). Kod düz metin saklanmaz:
 * sha256(numara:kullanıcı:kod). Gönderim/deneme sınırları e-posta koduyla
 * aynı kurallar (otp-guard): 60 sn bekleme, saatte 5 kod, 5 hatalı denemede
 * kilit. Sınır numaraya bağlı, böylece biri başkasının WhatsApp'ını kodla
 * dolduramaz; ayrıca bir kullanıcı saatte en fazla birkaç numaraya kod ister.
 */

type CodeRow = {
  phone: string;
  user_id: string | null;
  code_hash: string | null;
  expires_at: string | null;
  last_sent_at: string | null;
  window_started_at: string;
  sends_in_window: number;
  failed_attempts: number;
  locked_until: string | null;
};

const ms = (value: string | null) => (value ? Date.parse(value) : null);
const iso = (value: number | null) => (value == null ? null : new Date(value).toISOString());

function toSnapshot(row: CodeRow | null): GuardSnapshot | null {
  if (!row) return null;
  return {
    lastSentAtMs: ms(row.last_sent_at),
    windowStartedAtMs: ms(row.window_started_at) ?? Date.now(),
    sendsInWindow: row.sends_in_window,
    failedAttempts: row.failed_attempts,
    lockedUntilMs: ms(row.locked_until),
    codeHash: row.code_hash,
    expiresAtMs: ms(row.expires_at),
  };
}

function fromSnapshot(snapshot: GuardSnapshot) {
  return {
    code_hash: snapshot.codeHash,
    expires_at: iso(snapshot.expiresAtMs),
    last_sent_at: iso(snapshot.lastSentAtMs),
    window_started_at: iso(snapshot.windowStartedAtMs) ?? new Date().toISOString(),
    sends_in_window: snapshot.sendsInWindow,
    failed_attempts: snapshot.failedAttempts,
    locked_until: iso(snapshot.lockedUntilMs),
    updated_at: new Date().toISOString(),
  };
}

export function hashPhoneCode(phone: string, userId: string, code: string): string {
  return createHash("sha256").update(`${phone}:${userId}:${code}`).digest("hex");
}

/** Türkiye cep numarasını 905XXXXXXXXX biçimine getirir; değilse hata. */
export function requireMobilePhone(raw: string): string {
  const phone = normalizePhone(raw);
  if (!phone || !/^905\d{9}$/.test(phone)) throw new Error(PHONE_NOT_MOBILE_MESSAGE);
  return phone;
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

let requiredCache: { value: boolean; at: number } | null = null;

/** Kurucu panelindeki "Telefon doğrulaması zorunlu" anahtarı (30 sn önbellek). */
export async function isPhoneVerificationRequired(): Promise<boolean> {
  // Kod 0850'den gidiyordu; hat pasifken doğrulama istenmez.
  const { PLATFORM_WHATSAPP_ACTIVE } = await import("./whatsapp");
  if (!PLATFORM_WHATSAPP_ACTIVE) return false;
  if (requiredCache && Date.now() - requiredCache.at < 30_000) return requiredCache.value;
  const db = await admin();
  const { data, error } = await db
    .from("site_settings")
    .select("phone_verification_required")
    .eq("id", "global")
    .maybeSingle();
  // Sütun henüz yoksa (göç uygulanmadan) zorunluluk yok sayılır.
  const value = !error && Boolean(data?.phone_verification_required);
  requiredCache = { value, at: Date.now() };
  return value;
}

export function clearPhoneVerificationRequiredCache(): void {
  requiredCache = null;
}

export async function isPhoneVerifiedForUser(userId: string, phone: string): Promise<boolean> {
  const db = await admin();
  const { data, error } = await db
    .from("verified_phones")
    .select("phone, user_id")
    .eq("phone", phone)
    .or(`user_id.eq.${userId},user_id.is.null`)
    .limit(5);
  if (error) throw new Error(error.message);
  return isPhoneVerifiedFor(data ?? [], phone, userId);
}

/** Kodu üretir, numaranın sınırlarını uygular ve WhatsApp'tan gönderir. */
export async function sendPhoneCode(input: { userId: string; phone: string }): Promise<{
  expiresInMinutes: number;
}> {
  const { whatsappConfigured, sendPhoneVerificationCode } = await import("./whatsapp.server");
  if (!whatsappConfigured()) throw new Error(PHONE_VERIFICATION_UNAVAILABLE_MESSAGE);
  const phone = requireMobilePhone(input.phone);
  const db = await admin();

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await db
    .from("phone_verification_codes")
    .select("phone", { count: "exact", head: true })
    .eq("user_id", input.userId)
    .neq("phone", phone)
    .gte("last_sent_at", hourAgo);
  if ((count ?? 0) >= MAX_PHONE_CODES_PER_USER_PER_HOUR) {
    throw new Error("Çok fazla numaraya kod istediniz. Lütfen bir saat sonra tekrar deneyin.");
  }

  const { data: existing, error: readError } = await db
    .from("phone_verification_codes")
    .select("*")
    .eq("phone", phone)
    .maybeSingle();
  if (readError) throw new Error(readError.message);

  // Numara için başka bir hesabın geçerli kodu bekliyorsa üzerine yazılmaz:
  // yoksa herhangi bir kullanıcı başkasının bekleyen kodunu geçersiz kılardı.
  if (pendingCodeOwnedByOther(existing as CodeRow | null, input.userId, Date.now())) {
    throw new Error(PHONE_CODE_PENDING_FOR_OTHER_MESSAGE);
  }

  const code = randomInt(0, 10 ** OTP_CODE_LENGTH)
    .toString()
    .padStart(OTP_CODE_LENGTH, "0");
  const now = Date.now();
  // Sınır aşıldıysa Türkçe mesajla hata fırlatır.
  const issued = issuedGuardRow(
    toSnapshot(existing as CodeRow | null),
    now,
    hashPhoneCode(phone, input.userId, code),
  );
  const { error: writeError } = await db
    .from("phone_verification_codes")
    .upsert({ phone, user_id: input.userId, ...fromSnapshot(issued) }, { onConflict: "phone" });
  if (writeError) throw new Error(writeError.message);

  const sent = await sendPhoneVerificationCode(phone, code);
  if (!sent.ok) {
    // İletilmeyen kod kullanılamaz; gönderim sayacı korunur.
    await db
      .from("phone_verification_codes")
      .update({ code_hash: null, expires_at: null, updated_at: new Date().toISOString() })
      .eq("phone", phone)
      .eq("user_id", input.userId);
    throw new Error(PHONE_CODE_SEND_FAILED_MESSAGE);
  }
  const ttl = Math.round(((issued.expiresAtMs ?? now) - now) / 60000);
  return { expiresInMinutes: ttl };
}

/**
 * Kodu doğrular; doğruysa numarayı kullanıcıya bağlar. Kod tek kullanımlık:
 * eşleşme `code_hash = beklenen` koşullu güncellemeyle tüketilir.
 */
export async function verifyPhoneCode(input: {
  userId: string;
  phone: string;
  code: string;
}): Promise<{ phone: string }> {
  const phone = requireMobilePhone(input.phone);
  const code = parseExactOtpCode(input.code);
  if (!code) throw new Error(OTP_INVALID_MESSAGE);
  const db = await admin();
  const { data: existing, error } = await db
    .from("phone_verification_codes")
    .select("*")
    .eq("phone", phone)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const row = existing as CodeRow | null;
  // Kod yalnız onu isteyen hesapça denenebilir. Başka hesabın denemesi kayda
  // hiç dokunmaz: yoksa yanlış kod girerek başkasının doğrulamasını kilitlerdi.
  if (!codeRowBelongsTo(row, input.userId)) throw new Error(OTP_INVALID_MESSAGE);
  const snapshot = toSnapshot(row);
  const now = Date.now();
  const can = evaluateCanVerify(snapshot, now);
  if (!can.ok) throw new Error(can.error);

  const expected = hashPhoneCode(phone, input.userId, code);
  const matches =
    Boolean(snapshot?.codeHash) &&
    !isGuardExpired(snapshot!, now) &&
    hashesEqual(snapshot!.codeHash!, expected);

  if (matches) {
    const { data: consumed, error: consumeError } = await db
      .from("phone_verification_codes")
      .update({
        code_hash: null,
        expires_at: null,
        failed_attempts: 0,
        locked_until: null,
        updated_at: new Date().toISOString(),
      })
      .eq("phone", phone)
      .eq("code_hash", expected)
      .select("phone");
    if (consumeError) throw new Error(consumeError.message);
    if ((consumed ?? []).length === 1) {
      await rememberVerifiedPhone({ phone, userId: input.userId, method: "whatsapp" });
      return { phone };
    }
  }

  if (row) {
    const next = nextAfterFailedAttempt(snapshot, now);
    await db
      .from("phone_verification_codes")
      .update(fromSnapshot(next))
      .eq("phone", phone)
      .eq("user_id", input.userId);
    if (next.lockedUntilMs) throw new Error(OTP_LOCK_MESSAGE);
  }
  throw new Error(OTP_INVALID_MESSAGE);
}

/** Doğrulanmış numarayı kaydeder (zaten varsa sessizce geçer). */
export async function rememberVerifiedPhone(input: {
  phone: string;
  userId: string | null;
  method: "whatsapp" | "manual";
  verifiedBy?: string | null;
}): Promise<void> {
  const db = await admin();
  let query = db.from("verified_phones").select("id").eq("phone", input.phone).limit(1);
  query = input.userId ? query.eq("user_id", input.userId) : query.is("user_id", null);
  const { data } = await query;
  if ((data ?? []).length === 0) {
    const { error } = await db.from("verified_phones").insert({
      phone: input.phone,
      user_id: input.userId,
      method: input.method,
      verified_by: input.verifiedBy ?? null,
    });
    if (error && error.code !== "23505") throw new Error(error.message);
  }
  if (input.userId) {
    // Profil telefonu bu numaraysa profilde de "doğrulandı" görünsün.
    const { data: profile } = await db
      .from("profiles")
      .select("phone")
      .eq("id", input.userId)
      .maybeSingle();
    if (profile && normalizePhone(profile.phone) === input.phone) {
      await db.from("profiles").update({ phone_verified: true }).eq("id", input.userId);
    }
  }
}

/** Sipariş: zorunluluk açıksa siparişteki numara bu kullanıcı için doğrulanmış olmalı. */
export async function assertOrderPhoneVerified(userId: string, rawPhone: string): Promise<void> {
  if (!(await isPhoneVerificationRequired())) return;
  const phone = normalizePhone(rawPhone);
  if (!phone || !/^905\d{9}$/.test(phone)) throw new Error(PHONE_NOT_MOBILE_MESSAGE);
  if (!(await isPhoneVerifiedForUser(userId, phone))) {
    throw new Error(PHONE_VERIFICATION_REQUIRED_MESSAGE);
  }
}

/** Başvuru: zorunluluk açıksa iletişim telefonu başvuranca doğrulanmış olmalı. */
export async function assertApplicationPhoneVerified(
  userId: string,
  rawPhone: string,
): Promise<void> {
  if (!(await isPhoneVerificationRequired())) return;
  const phone = normalizePhone(rawPhone);
  if (!phone || !/^905\d{9}$/.test(phone)) throw new Error(PHONE_NOT_MOBILE_MESSAGE);
  if (!(await isPhoneVerifiedForUser(userId, phone))) {
    throw new Error(APPLICATION_PHONE_REQUIRED_MESSAGE);
  }
}

export type RestaurantPhoneState = {
  required: boolean;
  verified: boolean;
  contactPhone: string | null;
  normalized: string | null;
  mobile: boolean;
};

export async function getRestaurantPhoneState(restaurantId: string): Promise<RestaurantPhoneState> {
  const db = await admin();
  const [required, restaurant] = await Promise.all([
    isPhoneVerificationRequired(),
    db
      .from("restaurants")
      .select("contact_phone, phone_verified_number")
      .eq("id", restaurantId)
      .maybeSingle(),
  ]);
  if (restaurant.error) throw new Error(restaurant.error.message);
  const contactPhone = restaurant.data?.contact_phone ?? null;
  const normalized = normalizePhone(contactPhone);
  return {
    required,
    verified: isRestaurantPhoneVerified(restaurant.data?.phone_verified_number, normalized),
    contactPhone,
    normalized,
    mobile: Boolean(normalized && /^905\d{9}$/.test(normalized)),
  };
}

/** İşletme paneli: zorunluluk açıksa işletme telefonu doğrulanmış olmalı. */
export async function assertRestaurantPhoneVerified(restaurantId: string): Promise<void> {
  if (!(await isPhoneVerificationRequired())) return;
  const state = await getRestaurantPhoneState(restaurantId);
  if (!state.verified) throw new Error(VENDOR_PHONE_REQUIRED_MESSAGE);
}

export async function markRestaurantPhoneVerified(
  restaurantId: string,
  phone: string,
): Promise<void> {
  const db = await admin();
  const { error } = await db
    .from("restaurants")
    .update({ phone_verified_number: phone, phone_verified_at: new Date().toISOString() })
    .eq("id", restaurantId);
  if (error) throw new Error(error.message);
}
