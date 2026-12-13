import { SignJWT, importPKCS8 } from "jose";

/**
 * FCM (Firebase Cloud Messaging) HTTP v1 gönderimi (yalnız sunucu).
 *
 * Yalnızca yetkili bildirimleri kullanır (staff-push.server.ts): müşteri ve
 * işletmelere bildirim gönderilmez (sahibin kararı, 13 Aralık 2026). Bu yüzden
 * eski yayın konusu ("tüm cihazlar") gönderimi bilerek geri getirilmedi.
 *
 * firebase-admin SDK Cloudflare Workers'ta çalışmıyor; servis hesabı JWT'si
 * jose (Web Crypto) ile imzalanıyor.
 */

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env["FIREBASE_SERVICE_ACCOUNT_JSON"];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      console.error("[fcm] FIREBASE_SERVICE_ACCOUNT_JSON eksik alanlar içeriyor");
      return null;
    }
    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      private_key: parsed.private_key,
    };
  } catch {
    console.error("[fcm] FIREBASE_SERVICE_ACCOUNT_JSON geçerli JSON değil");
    return null;
  }
}

/** Gönderim için servis hesabı tanımlı ve okunabilir mi? */
export function fcmConfigured(): boolean {
  return readServiceAccount() !== null;
}

async function getAccessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > now + 60) {
    return cachedAccessToken.token;
  }

  const privateKey = await importPKCS8(account.private_key, "RS256");
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!response.ok) {
    throw new Error(`FCM OAuth token değişimi başarısız: ${response.status}`);
  }
  const json = (await response.json()) as { access_token: string; expires_in: number };
  cachedAccessToken = { token: json.access_token, expiresAt: now + json.expires_in };
  return json.access_token;
}

/** FCM hata gövdesinden yalnız makine kodunu ayıklar (jeton/metin günlüğe yazılmaz). */
function fcmErrorCode(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as {
      error?: { status?: string; details?: { errorCode?: string }[] };
    };
    return (
      parsed.error?.details?.find((detail) => detail.errorCode)?.errorCode ?? parsed.error?.status
    );
  } catch {
    return undefined;
  }
}

/**
 * Android uygulamasının açılışta kurduğu yüksek önemli bildirim kanalı.
 * Belirtilmezse bildirim normal önemli "Diğer" kanalına düşüp ekranda
 * belirmiyor.
 */
const ANDROID_CHANNEL_ID = "orders";

/**
 * Teslim edilemeyen mesaj bu süre sonunda düşer. Bir günü geçmiş "yeni
 * başvuru" bildirimi bir şey ifade etmiyor; geç gelmektense hiç gelmesin.
 */
const TTL_SECONDS = 86_400;

export type FcmPayload = {
  title: string;
  body: string;
  url?: string;
  /** Aynı olayın tekrarlanan bildirimi bir öncekinin yerine geçer. */
  collapseKey?: string;
  /** iOS'ta Odak modunu delip geçer ("time-sensitive"; uygulamada yetkisi açık). */
  urgent?: boolean;
};

export type FcmSendResult = "sent" | "invalid_token" | "error" | "unconfigured";

/** Gönderim sonucu + FCM'in kendi hata kodu (jeton ve metin içermez). */
export type FcmSendReport = { result: FcmSendResult; code?: string; status?: number };

/** Tek bir cihaz jetonuna gönderir. */
export async function sendFcmToToken(token: string, payload: FcmPayload): Promise<FcmSendReport> {
  const account = readServiceAccount();
  if (!account) return { result: "unconfigured" };

  try {
    const accessToken = await getAccessToken(account);
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          message: {
            token,
            // Üst düzey `notification` bilerek yok: Android'de veri-only mesajı
            // uygulamanın kendi servisi gösterir (doğru kanal, yüksek öncelik),
            // uygulama kapalıyken de.
            data: {
              title: payload.title,
              body: payload.body,
              channel_id: ANDROID_CHANNEL_ID,
              ...(payload.url ? { url: payload.url } : {}),
              ...(payload.collapseKey ? { dedupe_key: payload.collapseKey } : {}),
            },
            apns: {
              headers: {
                "apns-priority": "10",
                "apns-expiration": String(Math.floor(Date.now() / 1000) + TTL_SECONDS),
                ...(payload.collapseKey
                  ? { "apns-collapse-id": payload.collapseKey.slice(0, 64) }
                  : {}),
              },
              payload: {
                aps: {
                  alert: { title: payload.title, body: payload.body },
                  sound: "default",
                  ...(payload.urgent ? { "interruption-level": "time-sensitive" } : {}),
                },
                ...(payload.url ? { url: payload.url } : {}),
              },
            },
            android: {
              priority: "high",
              ttl: `${TTL_SECONDS}s`,
            },
          },
        }),
      },
    );
    if (response.ok) return { result: "sent" };

    const text = await response.text();
    if (
      (response.status === 404 || response.status === 400) &&
      /UNREGISTERED|INVALID_ARGUMENT|NOT_FOUND/i.test(text)
    ) {
      return { result: "invalid_token", status: response.status };
    }

    const errorCode = fcmErrorCode(text);
    if (errorCode === "THIRD_PARTY_AUTH_ERROR") {
      // iOS teslimatını APNs yapıyor; Firebase projesinde bu uygulamanın APNs
      // anahtarı yoksa her şey doğru olsa da iPhone'a bildirim ulaşmaz.
      console.error(
        "[fcm] APNs kimlik doğrulaması reddedildi: Firebase Console > Project Settings > Cloud Messaging > Apple app configuration bölümünde APNs anahtarı yok ya da bu uygulamaya ait değil.",
      );
    }
    console.error("[fcm] gönderim başarısız", { status: response.status, errorCode });
    return { result: "error", ...(errorCode ? { code: errorCode } : {}), status: response.status };
  } catch (error) {
    console.error("[fcm] gönderim hatası", {
      message: error instanceof Error ? error.message.slice(0, 200) : "bilinmiyor",
    });
    return { result: "error", code: "exception" };
  }
}
