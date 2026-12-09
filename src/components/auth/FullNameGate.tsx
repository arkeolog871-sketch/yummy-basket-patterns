import type { ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAccess } from "@/hooks/useAccess";
import { getMyProfile } from "@/lib/profile.functions";
import { isProfileComplete } from "@/lib/profile-completion";
import { ProfileCompletionForm } from "@/components/auth/ProfileCompletionForm";

/**
 * E-postası doğrulanmış müşteri hesaplarında (vendor/kurucu/bölge yöneticisi
 * hariç) profilde ad soyad ya da cep telefonu yoksa, çocuk içerik yerine
 * zorunlu profil tamamlama formu gösterir.
 *
 * YAŞANDI: bu kontrol önce yalnızca /auth sayfasının kendi akışına
 * eklenmişti. İşletme başvuru sayfasının (isletme-basvuru.tsx) ayrı,
 * bağımsız Google/Apple giriş düğmeleri olduğu ve hiç /auth'a uğramadığı
 * için, oradan Apple/Google ile giriş yapıp (Apple genelde isim
 * paylaşmıyor) başvuruyu yarıda bırakanlar adı hiç girmeden hesap
 * açabiliyordu. Bu bileşen, yeni bir giriş noktası eklendiğinde aynı
 * boşluğun tekrarlanmaması için paylaşılan tek nokta olarak tasarlandı.
 */
export function FullNameGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const access = useAccess();
  const fetchProfile = useServerFn(getMyProfile);

  const isCustomerAccount = !access.isVendor && !access.isFounder && !access.isPageManager;
  const profileQuery = useQuery({
    queryKey: ["my-profile-gate", user?.id ?? "anon"],
    enabled: Boolean(user) && isCustomerAccount,
    queryFn: () => fetchProfile(),
  });

  if (!user) return null;
  if (access.loading) {
    return <p className="mx-auto max-w-md px-4 py-16 text-sm text-muted-foreground">Yükleniyor…</p>;
  }
  if (isCustomerAccount && profileQuery.isLoading) {
    return <p className="mx-auto max-w-md px-4 py-16 text-sm text-muted-foreground">Yükleniyor…</p>;
  }
  if (!isCustomerAccount || isProfileComplete(profileQuery.data)) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 py-16">
      <ProfileCompletionForm userId={user.id} profile={profileQuery.data} idPrefix="gate" />
    </div>
  );
}
