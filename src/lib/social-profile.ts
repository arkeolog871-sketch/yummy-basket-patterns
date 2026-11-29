import { supabase } from "@/integrations/supabase/client";
import { hasCompleteFullName } from "@/lib/name-validation";

/**
 * Sosyal giriş (Google / Apple) sonrası profildeki ad soyad boşsa sağlayıcıdan
 * gelen isimle doldurur. Var olan ismin üzerine asla yazmaz.
 *
 * `fallbackName` yalnızca Apple için gerekli: Apple adı ID token'a koymaz,
 * sadece ilk yetkilendirmede native kimlik bilgisiyle bir kez verir. Bu yüzden
 * user_metadata'da hiç görünmez ve kaçırılırsa bir daha gelmez.
 *
 * YAŞANDI: Google hesabının kendi profil adı tek kelime olabiliyor (ör.
 * yalnızca "İsmail", soyadsız) — bu durumda Google `full_name`/`name` alanını
 * aynen o şekilde veriyor. Eskiden bu değer hiç kontrol edilmeden kaydediliyor,
 * "ad soyad tamamlandı" sayılıp kayıt kapısını atlatıyordu. Artık sağlayıcıdan
 * gelen aday da tamamlama ekranındakiyle AYNI kurala (ad VE soyad) tabi;
 * geçmezse hiç kaydedilmez, kullanıcı gerçek ad soyadını elle tamamlar.
 */
export async function fillFullNameFromProvider(fallbackName?: string): Promise<void> {
  try {
    const { data, error } = await supabase.auth.getUser();
    const user = data?.user;
    if (error || !user) return;

    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const candidate =
      str(meta["full_name"]) ||
      str(meta["name"]) ||
      str(meta["displayName"]) ||
      [str(meta["given_name"]), str(meta["family_name"])].filter(Boolean).join(" ") ||
      str(fallbackName);
    const fullName = candidate.slice(0, 120);
    if (!hasCompleteFullName(fullName)) return;

    const existing = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (existing.error) return;
    if (existing.data && (existing.data.full_name ?? "").trim()) return;

    await supabase
      .from("profiles")
      .upsert({ id: user.id, full_name: fullName }, { onConflict: "id" });
  } catch {
    // Profil adı doldurma girişin başarısına engel olmamalı.
  }
}
