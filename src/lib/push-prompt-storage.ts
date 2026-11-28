/**
 * Bildirim izni isteminin kalıcı durumu: hem aşağıdaki PushPermissionPrompt
 * (girişten bir süre sonra çıkan kayan kart) hem de kayıt kapısındaki tek
 * seferlik "İzinler" adımı (OnboardingPermissions) AYNI anahtarı okur/yazar —
 * biri karar verince diğeri bir daha sormaz.
 */
export type StoredPushStatus = "registered" | "declined" | "home-screen-hint-shown";
export type StoredPushState = { status: StoredPushStatus; at: number };

export const PUSH_PROMPT_STATE_KEY = (userId: string) => `silvan.push-prompt.v2.${userId}`;

/**
 * "Reddedildi"/"ana ekrana ekle ipucu gösterildi" durumları SONSUZA KADAR
 * sessiz kalmaz: kullanıcı fikrini Ayarlar'dan değiştirmiş ya da siteyi artık
 * ana ekrana eklemiş olabilir, bunu asla öğrenemeyiz. Bu süre sonunda bir kez
 * daha sorulur. "registered" bu kurala tabi değil — kalıcı.
 */
export const PUSH_PROMPT_RETRY_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export function readPushPromptState(userId: string): StoredPushState | null {
  try {
    const raw = window.localStorage.getItem(PUSH_PROMPT_STATE_KEY(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      "status" in parsed &&
      "at" in parsed &&
      typeof (parsed as StoredPushState).at === "number"
    ) {
      return parsed as StoredPushState;
    }
    return null;
  } catch {
    return null;
  }
}

export function writePushPromptState(userId: string, status: StoredPushStatus) {
  try {
    window.localStorage.setItem(
      PUSH_PROMPT_STATE_KEY(userId),
      JSON.stringify({ status, at: Date.now() }),
    );
  } catch {
    /* yok say */
  }
}
