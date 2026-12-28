import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, LogOut, MapPin, ShieldCheck, Store, User } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { AddressesSection } from "@/components/account/AddressesSection";
import { DeleteAccountSection } from "@/components/account/DeleteAccountSection";
import { PrivacyCenterSection } from "@/components/account/PrivacyCenterSection";
import { OrdersSection } from "@/components/account/OrdersSection";
import { ProfileSection } from "@/components/account/ProfileSection";
import { VendorPairingSection } from "@/components/account/VendorPairingSection";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getMyProfile } from "@/lib/profile.functions";
import { useAccess } from "@/hooks/useAccess";
import { shouldShowAccountChooser, usesBusinessPanelAsAccount } from "@/lib/account-navigation";
import { titleCaseTr } from "@/lib/title-case";
import { supabase } from "@/integrations/supabase/client";
import { toPublicErrorMessage } from "@/lib/public-error";

const TABS = ["profil", "siparisler", "adresler", "hesap"] as const;
type AccountTab = (typeof TABS)[number];

type AccountSearch = { sekme?: AccountTab };

export const Route = createFileRoute("/hesabim")({
  validateSearch: (search: Record<string, unknown>): AccountSearch => {
    const value = search["sekme"];
    return typeof value === "string" && (TABS as readonly string[]).includes(value)
      ? { sekme: value as AccountTab }
      : {};
  },
  head: () => ({
    meta: [
      { title: "Hesabım — SüperCep" },
      {
        name: "description",
        content:
          "Kişisel bilgilerinizi düzenleyin, sipariş geçmişinizi ve adreslerinizi yönetin, hesabınızın silinmesini talep edin.",
      },
      { property: "og:title", content: "Hesabım — SüperCep" },
      {
        property: "og:description",
        content: "Kişisel bilgiler, siparişler, adresler ve hesap yönetimi tek yerde.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <AccountPage />
    </RequireAuth>
  ),
});

/**
 * Sipariş ve adres sunucu fonksiyonları doğrulanmış e-posta ister
 * (assertVerifiedEmail). Hesabım sayfası doğrulanmamış kullanıcıyı da içeri
 * alır — doğrulama zaten burada yapılıyor — bu yüzden o sekmeler hata
 * göstermek yerine kullanıcıyı Kişisel bilgiler sekmesine yönlendirir.
 */
function VerifyFirst({ onGoToProfile }: { onGoToProfile: () => void }) {
  return (
    <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center">
      <p className="font-semibold">Önce e-posta adresinizi doğrulayın</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Sipariş geçmişiniz ve adresleriniz, hesabınız doğrulandıktan sonra görüntülenir.
      </p>
      <Button className="mt-5 rounded-full" onClick={onGoToProfile}>
        Kişisel bilgilere git
      </Button>
    </div>
  );
}

/**
 * Profil isteği sürerken doğrulama durumu bilinmiyor. Bu aralıkta
 * "doğrulayın" uyarısı basmak, doğrulanmış kullanıcıya yanlış bilgi verir.
 */
function SectionLoading() {
  return (
    <div className="rounded-3xl border border-border/70 bg-card p-10 text-center text-sm text-muted-foreground">
      Yükleniyor…
    </div>
  );
}

function SectionUnavailable() {
  return (
    <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center">
      <p className="font-semibold">Hesap bilgileriniz alınamadı</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Bağlantınızı kontrol edip sayfayı yenileyin.
      </p>
    </div>
  );
}

/** Doğrulama durumu bilinene kadar sekme içeriği yerine durum kutusu basar. */
function VerifiedGate({
  pending,
  failed,
  verified,
  onGoToProfile,
  children,
}: {
  pending: boolean;
  failed: boolean;
  verified: boolean;
  onGoToProfile: () => void;
  children: ReactNode;
}) {
  if (pending) return <SectionLoading />;
  if (failed) return <SectionUnavailable />;
  if (!verified) return <VerifyFirst onGoToProfile={onGoToProfile} />;
  return <>{children}</>;
}

function AccountChoice({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  /** İçeriği saran bağlantı; `content` onun içine yerleşir. */
  children: (content: ReactNode) => ReactNode;
}) {
  return (
    <Button
      asChild
      variant="outline"
      className="h-auto w-full justify-start gap-4 whitespace-normal rounded-3xl bg-card p-5 text-left shadow-card"
    >
      {children(
        <>
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">{title}</span>
            <span className="mt-1 block text-sm font-normal text-muted-foreground">
              {description}
            </span>
          </span>
          <ArrowRight className="size-5 shrink-0 text-muted-foreground" />
        </>,
      )}
    </Button>
  );
}

/** Panel yetkisi olanların Hesabım açılışı: kişisel hesap, işletme, yönetim. */
function AccountHome({
  isFounder,
  isVendor,
  regions,
}: {
  isFounder: boolean;
  isVendor: boolean;
  regions: ReadonlyArray<{ city: string; district: string }>;
}) {
  const regionNames = regions.map((region) => titleCaseTr(region.district)).join(", ");
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-3xl">Hesabım</h1>
      <p className="mt-2 text-sm text-muted-foreground">Gitmek istediğiniz bölümü seçin.</p>

      <div className="mt-8 grid gap-4">
        <AccountChoice
          icon={<User className="size-6" />}
          title="Kişisel hesap"
          description="Kişisel bilgileriniz, siparişleriniz, adresleriniz ve hesap ayarlarınız."
        >
          {(content) => (
            <Link to="/hesabim" search={{ sekme: "profil" }}>
              {content}
            </Link>
          )}
        </AccountChoice>

        {isFounder || isVendor ? (
          <AccountChoice
            icon={<Store className="size-6" />}
            title="İşletme paneli"
            description="İşletmenizi, ürünlerinizi ve siparişlerinizi yönetin."
          >
            {(content) => <Link to="/vendor/dashboard">{content}</Link>}
          </AccountChoice>
        ) : null}

        <AccountChoice
          icon={<ShieldCheck className="size-6" />}
          title={isFounder ? "Kurucu paneli" : "Yönetici paneli"}
          description={
            isFounder
              ? "Sayfa yönetimi, işletmeler ve diğer kurucu araçları."
              : `Yetkili bölgeniz: ${regionNames}. İşletmeler, başvurular ve siparişler.`
          }
        >
          {(content) => <Link to="/kurucu">{content}</Link>}
        </AccountChoice>
      </div>
    </div>
  );
}

function SignOutSection() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  async function handleSignOut() {
    setPending(true);
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut();
      await navigate({ to: "/auth", replace: true });
    } catch (error) {
      toast.error(toPublicErrorMessage(error, "Çıkış yapılamadı. Lütfen tekrar deneyin."));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-3xl border border-border/70 bg-card p-5 shadow-card">
      <p className="font-semibold">Oturum</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Bu cihazdaki hesabınızdan çıkış yapın. Ardından isterseniz başka bir hesapla giriş yapabilirsiniz.
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-4 rounded-full"
        disabled={pending}
        onClick={() => void handleSignOut()}
      >
        <LogOut className="size-4" />
        {pending ? "Çıkış yapılıyor…" : "Çıkış yap"}
      </Button>
    </section>
  );
}

function AccountPage() {
  const { sekme } = Route.useSearch();
  const navigate = useNavigate({ from: "/hesabim" });
  const fetchProfile = useServerFn(getMyProfile);
  const access = useAccess();
  const businessAccount = usesBusinessPanelAsAccount(access);
  const accountHome = shouldShowAccountChooser(access, sekme);

  useEffect(() => {
    if (access.loading || !businessAccount) return;
    void navigate({ to: "/vendor/dashboard", replace: true });
  }, [access.loading, businessAccount, navigate]);

  const {
    data: profile,
    isPending: profilePending,
    isError: profileError,
  } = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => fetchProfile(),
    enabled: !access.loading && !businessAccount && !accountHome,
  });
  const verified = Boolean(profile?.email_verified);

  const activeTab: AccountTab = sekme ?? "profil";
  const setTab = (next: string) =>
    void navigate({
      search: next === "profil" && !access.canManagePage ? {} : { sekme: next as AccountTab },
    });

  if (access.loading || businessAccount) return <SectionLoading />;
  if (accountHome) {
    return (
      <AccountHome
        isFounder={access.isFounder}
        isVendor={access.isVendor}
        regions={access.regions}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="text-3xl">Hesabım</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Kişisel bilgileriniz, sipariş geçmişiniz, adresleriniz ve hesap ayarlarınız tek yerde.
      </p>

      <Tabs value={activeTab} onValueChange={setTab} className="mt-6">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-2xl p-1">
          <TabsTrigger value="profil" className="gap-1.5 rounded-xl">
            <User className="size-4" /> Kişisel bilgiler
          </TabsTrigger>
          <TabsTrigger value="siparisler" className="gap-1.5 rounded-xl">
            <ClipboardList className="size-4" /> Siparişlerim
          </TabsTrigger>
          <TabsTrigger value="adresler" className="gap-1.5 rounded-xl">
            <MapPin className="size-4" /> Adreslerim
          </TabsTrigger>
          <TabsTrigger value="hesap" className="gap-1.5 rounded-xl">
            <ShieldCheck className="size-4" /> Hesap
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profil" className="mt-6">
          <ProfileSection />
        </TabsContent>

        <TabsContent value="siparisler" className="mt-6">
          <VerifiedGate
            pending={profilePending}
            failed={profileError}
            verified={verified}
            onGoToProfile={() => setTab("profil")}
          >
            <OrdersSection />
          </VerifiedGate>
        </TabsContent>

        <TabsContent value="adresler" className="mt-6">
          <VerifiedGate
            pending={profilePending}
            failed={profileError}
            verified={verified}
            onGoToProfile={() => setTab("profil")}
          >
            <AddressesSection />
          </VerifiedGate>
        </TabsContent>

        <TabsContent value="hesap" className="mt-6 space-y-6">
          <VendorPairingSection />

          <section className="rounded-3xl border border-border/70 bg-card p-5 shadow-card">
            <p className="font-semibold">Şifre</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Google veya Apple ile giriş yaptıysanız hesabınızda şifre yoktur. Buradan bir şifre
              belirleyip e-posta ve şifreyle de girebilirsiniz.
            </p>
            <Button asChild variant="outline" className="mt-3 rounded-full">
              <Link to="/sifre-sifirlama">Şifre belirle veya değiştir</Link>
            </Button>
          </section>

          <section className="rounded-3xl border border-border/70 bg-card p-5 shadow-card">
            <p className="font-semibold">Yasal metinler</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline" className="rounded-full">
                <Link to="/kvkk">KVKK Aydınlatma Metni</Link>
              </Button>
              <Button asChild variant="outline" className="rounded-full">
                <Link to="/gizlilik-politikasi">Gizlilik Politikası</Link>
              </Button>
              <Button asChild variant="outline" className="rounded-full">
                <Link to="/kullanim-kosullari">Kullanım Koşulları</Link>
              </Button>
            </div>
          </section>

          <PrivacyCenterSection />
          <SignOutSection />
          <DeleteAccountSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}
