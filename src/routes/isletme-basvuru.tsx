import { createFileRoute } from "@tanstack/react-router";
import { SellerIdentityFields } from "@/components/business/SellerIdentityCard";
import {
  EMPTY_SELLER_IDENTITY,
  sellerIdentityInput,
  sellerIdentitySchema,
  type SellerIdentityFormState,
} from "@/lib/seller-identity";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Store } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import {
  APPLICATION_EMAIL_SIGNUP_ALLOWED,
  LEGACY_EMAIL_SIGNIN_VISIBLE,
} from "@/lib/registration-options";
import { getMyProfile } from "@/lib/profile.functions";
import { SocialAccountButtons } from "@/components/auth/SocialAccountButtons";
import { EmailCodeLogin } from "@/components/auth/EmailCodeLogin";
import { FullNameGate } from "@/components/auth/FullNameGate";
import { startAppleOAuth, humanizeOAuthError as humanizeAppleOAuthError } from "@/lib/apple-oauth";
import { nativeOAuthBridge, startGoogleOAuth } from "@/lib/google-oauth";
import {
  hasNativeIosAuth,
  isIosNativeApp,
  signInWithNativeIosApple,
  signInWithNativeIosGoogle,
} from "@/lib/ios-native-auth";
import { useNativeGoogleSignIn } from "@/hooks/useNativeGoogleSignIn";

import {
  useAppCategories,
  useBusinessCategoryCatalog,
  useServiceAreas,
} from "@/hooks/useTaxonomy";
import { resolveCatalogSector, type BusinessCategoryEntry } from "@/lib/business-category-catalog";
import { CategorySearchField } from "@/components/business/CategorySearchField";
import { slugify, formatDateTime } from "@/lib/format";
import { toPublicErrorMessage } from "@/lib/public-error";
import { parseDecimalInput } from "@/lib/decimal-input";
import {
  submitBusinessApplication,
  listMyBusinessApplications,
} from "@/lib/business-applications.functions";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { PhoneVerificationDialog } from "@/components/phone/WhatsAppPhoneVerification";
import { APPLICATION_PHONE_REQUIRED_MESSAGE } from "@/lib/phone-verification";
import { LocationPicker } from "@/components/business/LocationPicker";
import { reverseGeocode } from "@/lib/reverse-geocode.functions";
import { officialRegionAtPoint } from "@/lib/official-region.functions";
import {
  OFFICIAL_REGION_OUTSIDE_MESSAGE,
  OFFICIAL_REGION_PENDING_MESSAGE,
  OFFICIAL_REGION_UNAVAILABLE_MESSAGE,
  type OfficialRegionResult,
} from "@/lib/official-region";
import {
  checkApplicationRegion,
  displayRegionName,
  locationMatchesRegion,
  locationMismatchMessage,
} from "@/lib/application-region";

export const Route = createFileRoute("/isletme-basvuru")({
  head: () => ({
    meta: [
      { title: "İşletme Başvurusu — SüperCep" },
      {
        name: "description",
        content:
          "İşletmenizi SüperCep'te yayınlamak için başvuru formunu doldurun; kurucu onayından sonra vitrinde yer alın.",
      },
      { property: "og:title", content: "İşletme Başvurusu — SüperCep" },
      {
        property: "og:description",
        content: "İşletmenizi platforma eklemek için başvurunuzu gönderin.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BusinessApplicationGate,
});

/**
 * Başvuru sayfasına girişte kimlik doğrulama: mevcut e-posta kodu (OTP) ve Apple
 * akışları yeniden kullanılır; doğrulanınca asıl form açılır.
 */
function BusinessApplicationGate() {
  const { user, loading } = useAuth();
  const verified = Boolean(user && user.email_confirmed_at);
  // Native akış başlayıp başarısız olursa giriş sessizce ölmesin: tarayıcıya düş.
  const { busy: googleNativeBusy, start: startNativeGoogle } = useNativeGoogleSignIn(() => {
    void startBrowserGoogle();
  });
  // Apple'ın Android için native bir giriş SDK'sı yok; tarayıcı tabanlı akış
  // orada güvenilir uygulamaya dönemiyor ve Apple'ın kendi App Store
  // incelemesi dışında bir gereksinim yok — Android'de hiç göstermiyoruz.
  // Sunucu köprüyü göremez; ilk render sunucuyla aynı olmalı, yoksa hydration
  // uyuşmazlığı oluşur (bkz. auth.tsx'teki aynı düzeltme).
  const [isAndroidNativeApp, setIsAndroidNativeApp] = useState(false);
  const [legacyOpen, setLegacyOpen] = useState(false);
  useEffect(() => {
    setIsAndroidNativeApp(Boolean(nativeOAuthBridge()));
  }, []);

  async function handleApple() {
    // iOS: giriş uygulama içinde tamamlanır (bkz. src/lib/ios-native-auth.ts).
    if (hasNativeIosAuth("signInWithApple")) {
      const native = await signInWithNativeIosApple();
      if (native.ok === null) return; // kullanıcı vazgeçti
      if (!native.ok) toast.error(native.error);
      return;
    }
    // Buraya düşmek, köprünün bulunamadığı anlamına gelir. iOS'ta tarayıcı
    // akışına geçmek Apple'ın reddettiği davranışı birebir geri getirir
    // (Guideline 4: "kullanıcı giriş için varsayılan tarayıcıya çıkarılıyor").
    // Uygulama içinde görünür bir hata vermek, uygulamadan çıkmaktan iyidir;
    // e-posta ile giriş her koşulda açık duruyor.
    if (isIosNativeApp()) {
      toast.error(
        "Giriş şu anda başlatılamadı. Uygulamayı kapatıp yeniden açın.",
      );
      return;
    }
    try {
      const result = await startAppleOAuth();
      if (!result.ok) toast.error(humanizeAppleOAuthError(result.error));
    } catch (error) {
      toast.error(
        humanizeAppleOAuthError(
          error instanceof Error ? error.message : "Apple girişi başlatılamadı.",
        ),
      );
    }
  }

  async function startBrowserGoogle() {
    try {
      const result = await startGoogleOAuth();
      if (!result.ok) toast.error(result.error);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Google girişi başlatılamadı.");
    }
  }

  async function handleGoogle() {
    // Credential Manager köprüsü varsa hesap seçimi uygulama içinde yapılır.
    if (startNativeGoogle()) return;
    if (hasNativeIosAuth("signInWithGoogle")) {
      const native = await signInWithNativeIosGoogle();
      if (native.ok === null) return; // kullanıcı vazgeçti
      if (!native.ok) toast.error(native.error);
      return;
    }
    // Buraya düşmek, köprünün bulunamadığı anlamına gelir. iOS'ta tarayıcı
    // akışına geçmek Apple'ın reddettiği davranışı birebir geri getirir
    // (Guideline 4: "kullanıcı giriş için varsayılan tarayıcıya çıkarılıyor").
    // Uygulama içinde görünür bir hata vermek, uygulamadan çıkmaktan iyidir;
    // e-posta ile giriş her koşulda açık duruyor.
    if (isIosNativeApp()) {
      toast.error(
        "Giriş şu anda başlatılamadı. Uygulamayı kapatıp yeniden açın.",
      );
      return;
    }
    await startBrowserGoogle();
  }

  if (loading) {
    return (
      <p className="mx-auto max-w-3xl px-4 py-10 text-sm text-muted-foreground">Yükleniyor…</p>
    );
  }

  if (!verified) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <header className="mb-6 text-center">
          <p className="inline-flex items-center gap-2 rounded-full bg-accent/30 px-3 py-1 text-xs font-medium text-accent-foreground">
            <Store className="size-4" /> İşletme başvurusu
          </p>
          <h1 className="mt-3 text-2xl font-semibold">Google veya Apple ile devam edin</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Başvuru hesabınıza bağlanır; e-postanız ve adınız forma otomatik yazılır.
          </p>
        </header>

        <div className="space-y-4 rounded-3xl border border-border bg-card p-5">
          <SocialAccountButtons
            onGoogle={() => void handleGoogle()}
            onApple={() => void handleApple()}
            googleBusy={googleNativeBusy}
            hideApple={isAndroidNativeApp}
          />
          <p className="text-center text-xs text-muted-foreground">
            Giriş tamamlanınca bu sayfaya dönüp başvurunuzu gönderebilirsiniz.
          </p>
          {LEGACY_EMAIL_SIGNIN_VISIBLE ? (
            <div className="border-t border-border/70 pt-3 text-center">
              <button
                type="button"
                data-testid="application-legacy-toggle"
                aria-expanded={legacyOpen}
                onClick={() => setLegacyOpen((open) => !open)}
                className="text-xs text-muted-foreground underline underline-offset-4"
              >
                Eski hesabım e-postayla açıldı
              </button>
              {legacyOpen ? (
                <div className="mt-3 text-left">
                  <EmailCodeLogin
                    idPrefix="application-otp"
                    allowSignUp={APPLICATION_EMAIL_SIGNUP_ALLOWED}
                    onVerified={() => {
                      toast.success("Doğrulama başarılı, formu doldurabilirsiniz.");
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <FullNameGate>
      <BusinessApplicationPage />
    </FullNameGate>
  );
}

const STATUS_LABELS: Record<string, string> = {
  pending: "İnceleniyor",
  approved: "Onaylandı",
  rejected: "Reddedildi",
};

/**
 * Sayıya çevrilen alanlar ve kullanıcının ekranda gördüğü adları. Ad olmadan
 * hata mesajı "bir sayı hatalı" demekten öteye geçemiyor; formda beş sayı
 * alanı var ve hangisi olduğunu bulmak kullanıcıya kalıyordu.
 */
const NUMERIC_FIELDS = [
  { key: "delivery_fee", label: "Teslimat ücreti" },
  { key: "min_order", label: "Min. sepet" },
  { key: "latitude", label: "Enlem" },
  { key: "longitude", label: "Boylam" },
] as const;

type NumericKey = (typeof NUMERIC_FIELDS)[number]["key"];
/** Konum alanları "iş yerim yok" seçilince boş (null) gider. */
type ParsedNumbers = Record<Exclude<NumericKey, "latitude" | "longitude">, number> & {
  delivery_minutes?: number;
  latitude: number | null;
  longitude: number | null;
};

const emptyForm = {
  name: "",
  slug: "",
  tagline: "",
  sector: "",
  category: "",
  cuisines: "",
  delivery_minutes: "30",
  delivery_fee: "0",
  min_order: "0",
  cover_image_url: "",
  /** Yerinde hizmet: dışarıya sipariş/teslimat yok (teslimat ücreti/min. sepet pasif). */
  onsite_only: false,
  /** İş yerim yok: adrese giderek hizmet (harita ve açık adres istenmez). */
  mobile_service: false,
  address: "",
  district: "",
  city: "",
  latitude: "",
  longitude: "",
  contact_email: "",
  contact_phone: "",
  contact_person: "",
  opens_at: "09:00",
  closes_at: "22:00",
  is_open_manual: true,
};

function BusinessApplicationPage() {
  const submit = useServerFn(submitBusinessApplication);
  const fetchMine = useServerFn(listMyBusinessApplications);
  const queryClient = useQueryClient();
  const { categories } = useAppCategories();
  const { catalog } = useBusinessCategoryCatalog();
  const { user } = useAuth();
  const [form, setForm] = useState(emptyForm);
  const [applicationSuccessOpen, setApplicationSuccessOpen] = useState(false);
  const applicationsRef = useRef<HTMLElement>(null);
  const [seller, setSeller] = useState<SellerIdentityFormState>(EMPTY_SELLER_IDENTITY);
  // Yazıp listeden seçilen kategori. "Kategori" alanı serbest metin olduğu
  // için yazı tek başına yeterli değil: esnaf öneriye dokunmadan devam
  // ederse sektör hiç belirlenmiyordu ve gönderimde sessizce ilk kategoriye
  // (o an "Kafe") düşüyordu. Artık gönderim, gerçekten bir öneriye
  // dokunulmuş (ya da Enter'la seçilmiş) olmasını şart koşuyor.
  const [pickedCategory, setPickedCategory] = useState<BusinessCategoryEntry | null>(null);
  // Haritaya verilen değer de ham Number() ile değil parseDecimalInput ile
  // okunur: virgüllü yazımda ("38,15") Number() NaN döndürüp işaretçiyi
  // sessizce kaybediyordu.
  const pickedLat = parseDecimalInput(form.latitude);
  const pickedLng = parseDecimalInput(form.longitude);
  const pickedPoint =
    pickedLat !== null && pickedLng !== null ? { lat: pickedLat, lng: pickedLng } : null;
  const loginEmail = user?.email ?? "";

  // Başvuru giriş kimliğine bağlanır: iletişim/kimlik alanları hesaptan otomatik
  // doldurulur (kullanıcı dilerse değiştirir). E-posta giriş e-postası olarak
  // gelir; farklı bir e-posta girilirse aşağıda kırmızı uyarı çıkar. Alanlar
  // yalnızca boşsa doldurulur ki kullanıcının kendi düzenlemesi ezilmesin.
  useEffect(() => {
    if (!user) return;
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const fullName =
      typeof meta["full_name"] === "string"
        ? meta["full_name"]
        : typeof meta["name"] === "string"
          ? meta["name"]
          : "";
    const metaPhone = typeof meta["phone"] === "string" ? meta["phone"] : "";
    setForm((prev) => ({
      ...prev,
      contact_person: prev.contact_person || fullName,
      contact_phone: prev.contact_phone || user.phone || metaPhone,
    }));
  }, [user]);

  // Apple adı yalnız ilk girişte paylaşır; sonrası için ad ve telefon profilden
  // okunur. Yine yalnız boş alanlar doldurulur.
  const fetchProfile = useServerFn(getMyProfile);
  const profile = useQuery({
    queryKey: ["application-profile-prefill", user?.id ?? "anon"],
    enabled: Boolean(user),
    queryFn: () => fetchProfile(),
  });
  const profileName = profile.data?.full_name ?? "";
  const profilePhone = profile.data?.phone ?? "";
  useEffect(() => {
    if (!profileName && !profilePhone) return;
    setForm((prev) => ({
      ...prev,
      contact_person: prev.contact_person || profileName,
      contact_phone: prev.contact_phone || profilePhone,
    }));
  }, [profileName, profilePhone]);

  const mine = useQuery({
    queryKey: ["my-business-applications"],
    queryFn: () => fetchMine(),
  });

  const geocode = useServerFn(reverseGeocode);
  const officialRegionLookup = useServerFn(officialRegionAtPoint);
  const { areas } = useServiceAreas();
  const exampleArea = areas[0];
  // İl/ilçe yalnız tanımlı bir hizmet bölgesiyse kabul edilir; hatalı alan
  // kırmızı uyarıyla gösterilir (yazmaya başlanınca ya da gönderim denenince).
  const [regionTouched, setRegionTouched] = useState(false);
  const regionCheck = checkApplicationRegion(areas, form.city, form.district);
  const regionErrors = regionCheck.ok ? {} : regionCheck.errors;
  const cityError = regionTouched || form.city.trim() ? regionErrors.city : undefined;
  const districtError = regionTouched || form.district.trim() ? regionErrors.district : undefined;
  // İl/ilçe kanıtı yalnız resmî MİDAS sınır verisidir. Adres önerisi için
  // kullanılan harita servisi bu kontrolün yerine geçmez.
  const [pinLookup, setPinLookup] = useState<OfficialRegionResult | null>(null);
  const pinPlace = pinLookup?.status === "found" ? pinLookup : null;
  const pinMismatch =
    !form.mobile_service && regionCheck.ok && locationMatchesRegion(pinPlace, regionCheck) === false
      ? pinPlace
      : null;
  const pinLookupError =
    form.mobile_service || pickedLat === null || pickedLng === null
      ? null
      : pinLookup?.status === "unavailable"
        ? OFFICIAL_REGION_UNAVAILABLE_MESSAGE
        : pinLookup?.status === "outside"
          ? OFFICIAL_REGION_OUTSIDE_MESSAGE
          : null;
  // useServerFn her çizimde yeni işlev verebilir; etki yalnız konum değişince çalışsın.
  const officialRegionRef = useRef(officialRegionLookup);
  officialRegionRef.current = officialRegionLookup;
  useEffect(() => {
    if (form.mobile_service || pickedLat === null || pickedLng === null) {
      setPinLookup(null);
      return;
    }
    setPinLookup(null);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void officialRegionRef.current({ data: { lat: pickedLat, lng: pickedLng } })
        .then((result) => {
          if (cancelled) return;
          setPinLookup(result);
          if (result.status !== "found") return;
          setForm((prev) => ({
            ...prev,
            city: displayRegionName(result.city),
            district: displayRegionName(result.district),
          }));
        })
        .catch(() => {
          if (!cancelled) setPinLookup({ status: "unavailable" });
        });
    }, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.mobile_service, pickedLat, pickedLng]);
  const activeSector = form.sector;

  /**
   * Sayı alanları gönderimden önce burada okunur. Biri okunamazsa istek hiç
   * gönderilmez: sunucuya NaN gidince dönen cevap "Expected number, received
   * nan" oluyordu — İngilizce ve hangi alan olduğunu söylemiyor.
   */
  function readNumbers(): ParsedNumbers | null {
    const parsed = {} as Record<NumericKey, number | null>;
    for (const field of NUMERIC_FIELDS) {
      // İş yeri yoksa konum gönderilmez (haritada işaret kalmış olsa bile).
      if (form.mobile_service && (field.key === "latitude" || field.key === "longitude")) {
        parsed[field.key] = null;
        continue;
      }
      const value = parseDecimalInput(form[field.key]);
      if (value === null) {
        toast.error(`${field.label}: sayı olarak girin. Ondalık için virgül kullanabilirsiniz.`);
        return null;
      }
      parsed[field.key] = value;
    }
    return parsed as ParsedNumbers;
  }

  const submitMutation = useMutation({
    mutationFn: (numbers: ParsedNumbers) =>
      submit({
        data: {
          slug: form.slug,
          name: form.name.trim(),
          tagline: form.tagline.trim(),
          category: form.category.trim().slice(0, 40),
          sector: activeSector,
          cuisines: [],
          delivery_minutes: 30,
          delivery_fee: numbers.delivery_fee,
          min_order: numbers.min_order,
          cover_image_url: form.cover_image_url.trim(),
          onsite_only: form.onsite_only,
          mobile_service: form.mobile_service,
          address: form.mobile_service ? null : form.address.trim(),
          district: form.district.trim(),
          city: form.city.trim(),
          latitude: numbers.latitude,
          longitude: numbers.longitude,
          contact_email: loginEmail.trim(),
          contact_phone: form.contact_phone.trim(),
          contact_person: form.contact_person.trim(),
          opens_at: form.opens_at,
          closes_at: form.closes_at,
          is_open_manual: form.is_open_manual,
          // Vergi durumu seçilmediyse resmî bilgi gönderilmez.
          seller: seller.legal_entity_type ? sellerIdentityInput(seller) : null,
        },
      }),
    onSuccess: () => {
      setApplicationSuccessOpen(true);
      setForm(emptyForm);
      setSeller(EMPTY_SELLER_IDENTITY);
      void queryClient.invalidateQueries({ queryKey: ["my-business-applications"] });
    },
    onError: (error: Error, numbers) => {
      const message = toPublicErrorMessage(error, "Başvuru gönderilemedi.");
      // Zorunluluk açıksa işletme telefonu WhatsApp koduyla doğrulanır,
      // doğrulanınca başvuru kendiliğinden tekrar gönderilir.
      if (message === APPLICATION_PHONE_REQUIRED_MESSAGE) {
        setPhoneCheck({ phone: form.contact_phone.trim(), numbers });
        return;
      }
      toast.error(message);
    },
  });
  const [phoneCheck, setPhoneCheck] = useState<{ phone: string; numbers: ParsedNumbers } | null>(
    null,
  );

  const rows = mine.data ?? [];

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <header className="mb-8">
        <p className="inline-flex items-center gap-2 rounded-full bg-accent/30 px-3 py-1 text-xs font-medium text-accent-foreground">
          <Store className="size-4" /> İşletme başvurusu
        </p>
        <h1 className="mt-3 text-3xl font-semibold">İşletmenizi platforma ekleyin</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Vergi bilgileri dışındaki alanlar zorunludur. İşletmeniz giriş yaptığınız hesaba bağlanır;
          iletişim bilgileri hesabınızdan otomatik doldurulur. Başvurunuz kurucu tarafından
          incelenip onaylandığında işletme hesabınız etkinleşir.
        </p>
      </header>

      <form
        className="space-y-4 rounded-3xl border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pickedCategory || pickedCategory.name !== form.category.trim()) {
            toast.error("İşletme türünüzü yazıp listeden bir öneriye dokunarak seçin.");
            return;
          }
          if (!form.mobile_service && (!form.latitude.trim() || !form.longitude.trim())) {
            toast.error("Haritadan işletmenizin konumunu işaretleyin.");
            return;
          }
          if (!regionCheck.ok) {
            setRegionTouched(true);
            toast.error("İl ve ilçe bilgisi hatalı. Kırmızı işaretli alanı düzeltin.");
            return;
          }
          if (pinMismatch) {
            toast.error(locationMismatchMessage(pinMismatch));
            return;
          }
          if (!form.mobile_service && pinLookup?.status !== "found") {
            setRegionTouched(true);
            toast.error(pinLookupError ?? OFFICIAL_REGION_PENDING_MESSAGE);
            return;
          }
          if (!loginEmail.trim()) {
            toast.error("Giriş e-postanız bulunamadı. Lütfen tekrar giriş yapın.");
            return;
          }
          // Vergi bilgileri isteğe bağlı; girildiyse numara biçimi baştan denetlenir.
          if (seller.legal_entity_type) {
            const checked = sellerIdentitySchema.safeParse(sellerIdentityInput(seller));
            if (!checked.success) {
              toast.error(checked.error.issues[0]?.message ?? "Vergi bilgilerini kontrol edin.");
              return;
            }
          }
          const numbers = readNumbers();
          if (!numbers) return;
          submitMutation.mutate(numbers);
        }}
      >
        <div className="space-y-1">
          <Label>İşletme adı</Label>
          <Input
            value={form.name}
            onChange={(event) => {
              const name = event.target.value;
              setForm((current) => ({
                ...current,
                name,
                slug: slugify(name),
              }));
            }}
            required
          />
        </div>
        <div className="space-y-1">
          <Label>Kısa tanıtım</Label>
          <Textarea
            value={form.tagline}
            onChange={(event) => setForm({ ...form, tagline: event.target.value.slice(0, 160) })}
            maxLength={160}
            required
          />
          {/* Sunucu 160 karakterle sınırlıyor; sınırı burada da göstererek
              esnafın uzun tanıtım yazıp gönderimde hata almasını engelliyoruz. */}
          <p className="text-right text-xs text-muted-foreground">{form.tagline.length}/160</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="business-category">Kategori</Label>
          <CategorySearchField
            catalog={catalog}
            value={form.category}
            inputId="business-category"
            required
            placeholder="İşletme türünüzü yazın: kasap, kuaför, oto yıkama…"
            onChange={(category) => {
              // Yazı değişince önceki seçim artık geçerli değil: yeniden
              // listeden seçilmeden gönderim engellenir.
              setPickedCategory(null);
              setForm((current) => ({ ...current, category, sector: "" }));
            }}
            onPick={(entry) => {
              setPickedCategory(entry);
              setForm((current) => ({
                ...current,
                category: entry.name,
                // Seçilen alt türün bağlı olduğu ana kategori otomatik işaretlenir.
                sector:
                  resolveCatalogSector(
                    entry,
                    categories.map((item) => item.slug),
                  ) ?? current.sector,
              }));
            }}
            sectorLabel={(entry) => {
              const slug = resolveCatalogSector(
                entry,
                categories.map((item) => item.slug),
              );
              return categories.find((item) => item.slug === slug)?.label ?? null;
            }}
          />
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-border p-3">
          <span className="text-sm">
            <span className="font-medium">Yerinde hizmet</span>
            <span className="block text-xs text-muted-foreground">
              Dışarıya sipariş/teslimat yapmıyorum (oto yıkama, kuaför, usta vb.). Müşteriler bu
              işletmeden sipariş veremez, sadece bilgi görür.
            </span>
          </span>
          <Switch
            checked={form.onsite_only}
            onCheckedChange={(checked) =>
              setForm({
                ...form,
                onsite_only: checked,
                ...(checked ? { delivery_fee: "0", min_order: "0" } : {}),
              })
            }
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Teslimat ücreti</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.delivery_fee}
              onChange={(event) => setForm({ ...form, delivery_fee: event.target.value })}
              disabled={form.onsite_only}
              required={!form.onsite_only}
            />
          </div>
          <div className="space-y-1">
            <Label>Min. sepet</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.min_order}
              onChange={(event) => setForm({ ...form, min_order: event.target.value })}
              disabled={form.onsite_only}
              required={!form.onsite_only}
            />
          </div>
        </div>

        <div className="space-y-2 rounded-2xl border border-border p-3">
          <p className="text-xs font-medium text-muted-foreground">
            {form.mobile_service ? "Hizmet bölgesi (zorunlu)" : "Konum bilgileri (zorunlu)"}
          </p>
          {form.mobile_service ? null : (
            <Input
              placeholder="Açık adres (Mahalle, sokak, no)"
              value={form.address}
              onChange={(event) => setForm({ ...form, address: event.target.value })}
              required
            />
          )}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="application-city">İl</Label>
              <Input
                id="application-city"
                data-testid="application-city"
                placeholder={exampleArea ? `ör. ${displayRegionName(exampleArea.city)}` : "İl"}
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
                aria-invalid={cityError ? true : undefined}
                aria-describedby={cityError ? "application-city-error" : undefined}
                className={cityError ? "border-destructive! focus-visible:ring-destructive" : ""}
                required
              />
              {cityError ? (
                <p
                  id="application-city-error"
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {cityError}
                </p>
              ) : null}
            </div>
            <div className="space-y-1">
              <Label htmlFor="application-district">İlçe</Label>
              <Input
                id="application-district"
                data-testid="application-district"
                placeholder={
                  exampleArea ? `ör. ${displayRegionName(exampleArea.district)}` : "İlçe"
                }
                value={form.district}
                onChange={(event) => setForm({ ...form, district: event.target.value })}
                aria-invalid={districtError ? true : undefined}
                aria-describedby={districtError ? "application-district-error" : undefined}
                className={districtError ? "border-destructive! focus-visible:ring-destructive" : ""}
                required
              />
              {districtError ? (
                <p
                  id="application-district-error"
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {districtError}
                </p>
              ) : null}
            </div>
          </div>
          {pinMismatch ? (
            <p
              role="alert"
              data-testid="application-location-mismatch"
              className="rounded-xl border border-destructive bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {locationMismatchMessage(pinMismatch)}
            </p>
          ) : null}
          {pinLookupError ? (
            <p
              role="alert"
              data-testid="application-official-region-error"
              className="rounded-xl border border-destructive bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {pinLookupError}
            </p>
          ) : null}
          {!form.mobile_service && pickedLat !== null && pickedLng !== null && !pinLookup ? (
            <p className="text-xs text-muted-foreground">{OFFICIAL_REGION_PENDING_MESSAGE}</p>
          ) : null}
          {pinPlace ? (
            <p className="text-xs text-muted-foreground">
              Konum ilçe sınırı verisiyle doğrulandı.
            </p>
          ) : null}
          {/* İş yeri yoksa harita pasif: işaretlenemez, konum gönderilmez. */}
          <div
            className={form.mobile_service ? "pointer-events-none select-none opacity-40" : ""}
            aria-disabled={form.mobile_service || undefined}
            inert={form.mobile_service || undefined}
          >
            <LocationPicker
              disabled={form.mobile_service}
              value={pickedPoint}
              onCurrentLocation={(point) => {
                void geocode({ data: point }).then((place) => {
                  if (!place?.address) return;
                  // Açık adres önerisi serbest metindir; il/ilçe ise yalnız
                  // yukarıdaki resmî MİDAS kontrolünden doldurulur.
                  setForm((prev) => ({ ...prev, address: place.address }));
                });
              }}
              onChange={(point) =>
                setForm((prev) => ({
                  ...prev,
                  latitude: point.lat.toFixed(6),
                  longitude: point.lng.toFixed(6),
                }))
              }
            />
            {/* Haritaya dokunmadan doğrudan koordinat girmek isteyenler için;
                buraya yazılan değer haritadaki işaretçiyi de taşır. */}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Input
                placeholder="Enlem (ör. 38.139300)"
                inputMode="decimal"
                value={form.latitude}
                onChange={(event) => setForm({ ...form, latitude: event.target.value })}
              />
              <Input
                placeholder="Boylam (ör. 41.001200)"
                inputMode="decimal"
                value={form.longitude}
                onChange={(event) => setForm({ ...form, longitude: event.target.value })}
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-primary"
              checked={form.mobile_service}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, mobile_service: event.target.checked }))
              }
            />
            <span className="text-sm">
              <span className="font-medium">İş yerim yok</span>
              <span className="block text-xs text-muted-foreground">
                Müşterinin adresine giderek hizmet veriyorum (tesisatçı, usta, nakliye vb.). Harita
                ve açık adres istenmez; müşterilere “Adrese gelir” ve hizmet bölgeniz (ilçe, il)
                gösterilir.
              </span>
            </span>
          </label>
        </div>

        <div className="space-y-2 rounded-2xl border border-border p-3">
          <p className="text-xs font-medium text-muted-foreground">
            İletişim — işletmeniz giriş hesabınıza bağlanır; ad ve telefon hesabınızdan otomatik
            dolduruldu, gerekirse düzenleyin
          </p>
          {/* İşletme e-postası ayrı bir alan değil: her zaman giriş e-postasıdır
              (e-posta/Google/Apple ile giriş). Kullanıcı düzenleyemez, ek doğrulama
              istenmez — hesabın kendisi zaten doğrulanmış giriş kimliğidir. */}
          <div className="rounded-xl border border-border bg-muted/40 px-3 py-2">
            <p className="text-xs text-muted-foreground">İşletme e-postası (giriş hesabınız)</p>
            <p className="mt-0.5 break-all text-sm font-medium">{loginEmail || "—"}</p>
          </div>
          <Input
            type="tel"
            inputMode="tel"
            placeholder="İşletme telefonu (05xx xxx xx xx)"
            value={form.contact_phone}
            onChange={(event) => setForm({ ...form, contact_phone: event.target.value })}
            required
          />
          <Input
            placeholder="Yetkili ad soyad (kişisel isim)"
            autoComplete="name"
            value={form.contact_person}
            onChange={(event) => setForm({ ...form, contact_person: event.target.value })}
            required
          />
        </div>

        <div className="space-y-3 rounded-2xl border border-border p-3">
          <p className="text-xs font-medium text-muted-foreground">
            Vergi bilgileri (isteğe bağlı) — vergi levhanız varsa doldurun; yoksa boş bırakıp
            başvurabilirsiniz, sonra panelden de ekleyebilirsiniz
          </p>
          <SellerIdentityFields value={seller} onChange={setSeller} idPrefix="application-seller" />
        </div>

        <div className="space-y-3 rounded-2xl border border-border p-3">
          <p className="text-xs font-medium text-muted-foreground">Çalışma saatleri (zorunlu)</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">Açılış</Label>
              <Input
                type="time"
                value={form.opens_at}
                onChange={(event) => setForm({ ...form, opens_at: event.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Kapanış</Label>
              <Input
                type="time"
                value={form.closes_at}
                onChange={(event) => setForm({ ...form, closes_at: event.target.value })}
                required
              />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">Şu an sipariş alıyor</span>
            <Switch
              checked={form.is_open_manual}
              onCheckedChange={(checked) => setForm({ ...form, is_open_manual: checked })}
            />
          </div>
        </div>

        <Button type="submit" className="rounded-full" disabled={submitMutation.isPending}>
          Başvuruyu gönder
        </Button>
      </form>
      {phoneCheck ? (
        <PhoneVerificationDialog
          open
          purpose="application"
          phone={phoneCheck.phone}
          onOpenChange={(open) => {
            if (!open) setPhoneCheck(null);
          }}
          onVerified={() => {
            const { numbers } = phoneCheck;
            setPhoneCheck(null);
            toast.success("Telefon doğrulandı.");
            submitMutation.mutate(numbers);
          }}
        />
      ) : null}

      <AlertDialog open={applicationSuccessOpen} onOpenChange={setApplicationSuccessOpen}>
        <AlertDialogContent
          className="w-[calc(100%_-_2rem)] max-w-md rounded-3xl"
          onEscapeKeyDown={(event) => event.preventDefault()}
        >
          <AlertDialogHeader className="items-center text-center">
            <CheckCircle2 className="size-12 text-success" aria-hidden />
            <AlertDialogTitle className="text-xl">Tebrikler, başvurunuz alınmıştır!</AlertDialogTitle>
            <AlertDialogDescription className="leading-6">
              Başvurunuz ekibimiz tarafından inceleniyor ve genellikle birkaç dakika ile birkaç
              saat arasında sonuçlanır. Durumunu bu sayfadaki “Başvurularım” bölümünden takip
              edebilirsiniz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogAction
            className="w-full rounded-full"
            onClick={() => {
              setApplicationSuccessOpen(false);
              window.requestAnimationFrame(() => {
                applicationsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              });
            }}
          >
            Tamam
          </AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>

      <section ref={applicationsRef} className="mt-8 scroll-mt-24">
        <h2 className="text-lg font-semibold">Başvurularım</h2>
        {mine.isLoading ? (
          <p className="mt-2 text-sm text-muted-foreground">Yükleniyor…</p>
        ) : rows.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Henüz başvurunuz yok.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {rows.map((row) => (
              <div key={row.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{row.name}</p>
                  <span className="rounded-full bg-accent/30 px-3 py-1 text-xs text-accent-foreground">
                    {STATUS_LABELS[row.status] ?? row.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatDateTime(row.created_at)} · /{row.slug}
                </p>
                {row.status === "approved" ? (
                  <p className="mt-2 text-sm">
                    İşletmenizi şu e-posta ile yönetebilirsiniz:{" "}
                    <strong className="break-all">{row.contact_email}</strong>
                  </p>
                ) : null}
                {row.founder_note ? (
                  <p className="mt-2 text-sm text-muted-foreground">Not: {row.founder_note}</p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
