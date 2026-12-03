import { supabase } from "@/integrations/supabase/client";
import { checkFullName } from "@/lib/name-validation";
import { writeOwnProfile } from "@/lib/own-profile-write";

/**
 * Sosyal giriş (Google / Apple) sonrası profildeki ad soyad boşsa sağlayıcıdan
 * gelen isimle doldurur. Var olan ismin üzerine asla yazmaz.
 *
 * `fallbackName` yalnızca Apple için gerekli: Apple adı ID token'a koymaz,
 * sadece ilk yetkilendirmede native kimlik bilgisiyle bir kez verir. Bu yüzden
 * user_metadata'da hiç görünmez ve kaçırılırsa bir daha gelmez.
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
    const fullName = candidate.replace(/\s+/g, " ").slice(0, 120);
    // Kapı (HomeAuthGate) ad VE soyad istiyor; geçmeyecek bir değeri yazmak
    // yalnızca "dolu ama geçersiz" bir profil bırakır.
    if (!fullName || !checkFullName(fullName).ok) return;

    const existing = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (existing.error) return;
    if (existing.data && checkFullName(existing.data.full_name ?? "").ok) return;

    await writeOwnProfile(supabase, user.id, { full_name: fullName });
  } catch {
    // Profil adı doldurma girişin başarısına engel olmamalı.
  }
}
