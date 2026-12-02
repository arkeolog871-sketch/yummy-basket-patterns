import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Clock, Lock, MapPin, Phone, Store, Truck } from "lucide-react";
import { getVendorProfile, saveVendorProfile } from "@/lib/vendor-profile.functions";
import {
  formToProfile,
  type VendorProfileForm as FormState,
  type VendorProfileInput,
} from "@/lib/vendor-profile";
import { DELIVERY_TYPES, isDeliveryType } from "@/lib/delivery";
import { parseDecimalInput } from "@/lib/decimal-input";
import { toPublicErrorMessage } from "@/lib/public-error";
import { reverseGeocode } from "@/lib/reverse-geocode.functions";
import { LocationPicker } from "@/components/business/LocationPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type Profile = Awaited<ReturnType<typeof getVendorProfile>>;

function toForm(profile: Profile): FormState {
  return {
    tagline: profile.tagline ?? "",
    cuisines: (profile.cuisines ?? []).join(", "),
    contact_person: profile.contact_person ?? "",
    contact_phone: profile.contact_phone ?? "",
    mobile_service: profile.mobile_service,
    address: profile.address ?? "",
    district: profile.district ?? "",
    city: profile.city ?? "",
    latitude: profile.latitude == null ? "" : String(profile.latitude),
    longitude: profile.longitude == null ? "" : String(profile.longitude),
    maps_url: profile.maps_url ?? "",
    opens_at: profile.opens_at?.slice(0, 5) ?? "",
    closes_at: profile.closes_at?.slice(0, 5) ?? "",
    onsite_only: profile.onsite_only,
    delivery_type: isDeliveryType(profile.delivery_type) ? profile.delivery_type : "kurye",
    delivery_fee: String(profile.delivery_fee ?? 0),
    min_order: String(profile.min_order ?? 0),
    delivery_minutes: String(profile.delivery_minutes ?? 0),
  };
}

function Section({
  icon,
  title,
  hint,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
        </div>
      </div>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

function Locked({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/40 px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-medium">{value || "—"}</p>
      </div>
      <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </div>
  );
}

/**
 * İşletmenin kendi bilgilerini düzenlediği tek form ("İşletmem" sekmesi).
 * İsim, kategori ve e-posta kilitli gösterilir; değişiklik için kurucuya
 * yazılması söylenir (bkz. vendor-profile.ts).
 */
export function VendorProfileForm({ onSaved }: { onSaved?: () => void }) {
  const queryClient = useQueryClient();
  const fetchProfile = useServerFn(getVendorProfile);
  const save = useServerFn(saveVendorProfile);
  const geocode = useServerFn(reverseGeocode);
  const profile = useQuery({ queryKey: ["vendor-profile"], queryFn: () => fetchProfile() });
  const [form, setForm] = useState<FormState | null>(null);

  useEffect(() => {
    if (profile.data) setForm(toForm(profile.data));
  }, [profile.data]);

  const mutation = useMutation({
    mutationFn: (data: VendorProfileInput) => save({ data }),
    onSuccess: async () => {
      toast.success("Bilgileriniz kaydedildi");
      await queryClient.invalidateQueries({ queryKey: ["vendor-profile"] });
      onSaved?.();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  if (profile.isLoading || (!form && !profile.isError)) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Yükleniyor…</p>;
  }
  if (profile.isError || !profile.data || !form) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        İşletme bilgileri alınamadı. Sayfayı yenileyin.
      </p>
    );
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  const lat = parseDecimalInput(form.latitude);
  const lng = parseDecimalInput(form.longitude);
  const picked = lat !== null && lng !== null ? { lat, lng } : null;

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const result = formToProfile(form);
        if (typeof result === "string") {
          toast.error(result);
          return;
        }
        mutation.mutate(result);
      }}
    >
      <Section
        icon={<Store className="size-4" />}
        title="Tanıtım"
        hint="Müşterilerin işletme sayfanızda ve kartınızda gördüğü bilgiler."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <Locked label="İşletme adı" value={profile.data.name} />
          <Locked label="Kategori" value={profile.data.category} />
        </div>
        <p className="text-xs text-muted-foreground">
          İsim ve kategori değişikliği için sayfa yöneticisine yazın.
        </p>
        <div className="space-y-1">
          <Label htmlFor="vp-tagline">Kısa açıklama</Label>
          <Textarea
            id="vp-tagline"
            rows={2}
            maxLength={160}
            placeholder="Örn. Taş fırında lahmacun ve pide, 1998'den beri"
            value={form.tagline}
            onChange={(event) => set("tagline", event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="vp-cuisines">Etiketler</Label>
          <Input
            id="vp-cuisines"
            placeholder="Virgülle ayırın: lahmacun, pide, kebap"
            value={form.cuisines}
            onChange={(event) => set("cuisines", event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            En çok 8 etiket; aramada bulunmanızı sağlar.
          </p>
        </div>
      </Section>

      <Section
        icon={<Phone className="size-4" />}
        title="İletişim"
        hint="Telefon numaranız işletme sayfanızda görünür ve panele girişte de kullanılır."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="vp-phone">İşletme telefonu</Label>
            <Input
              id="vp-phone"
              type="tel"
              inputMode="tel"
              required
              placeholder="05xx xxx xx xx"
              value={form.contact_phone}
              onChange={(event) => set("contact_phone", event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vp-person">Yetkili ad soyad</Label>
            <Input
              id="vp-person"
              required
              autoComplete="name"
              value={form.contact_person}
              onChange={(event) => set("contact_person", event.target.value)}
            />
          </div>
        </div>
        <Locked label="E-posta (giriş hesabınız)" value={profile.data.contact_email ?? ""} />
      </Section>

      <Section
        icon={<MapPin className="size-4" />}
        title="Konum"
        hint="Müşteriler yol tarifini buradan alır."
      >
        <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-border bg-muted/40 px-3 py-2.5">
          <span className="text-sm">
            <span className="font-medium">İş yerim yok</span>
            <span className="block text-xs text-muted-foreground">
              Müşterinin adresine giderek hizmet veriyorum. Adres ve harita istenmez; hizmet
              bölgeniz (ilçe, il) gösterilir.
            </span>
          </span>
          <Switch
            checked={form.mobile_service}
            onCheckedChange={(checked) => set("mobile_service", checked)}
            aria-label="İş yerim yok"
          />
        </label>
        {form.mobile_service ? null : (
          <div className="space-y-1">
            <Label htmlFor="vp-address">Açık adres</Label>
            <Input
              id="vp-address"
              placeholder="Mahalle, sokak, no"
              value={form.address}
              onChange={(event) => set("address", event.target.value)}
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="vp-district">İlçe</Label>
            <Input
              id="vp-district"
              required
              value={form.district}
              onChange={(event) => set("district", event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vp-city">İl</Label>
            <Input
              id="vp-city"
              required
              value={form.city}
              onChange={(event) => set("city", event.target.value)}
            />
          </div>
        </div>
        {form.mobile_service ? null : (
          <>
            <LocationPicker
              value={picked}
              label="Haritada işletmenizin yeri"
              onCurrentLocation={(point) => {
                void geocode({ data: point }).then((place) => {
                  if (!place) return;
                  setForm((prev) =>
                    prev
                      ? {
                          ...prev,
                          address: place.address || prev.address,
                          district: place.district || prev.district,
                          city: place.city || prev.city,
                        }
                      : prev,
                  );
                });
              }}
              onChange={(point) =>
                setForm((prev) =>
                  prev
                    ? { ...prev, latitude: point.lat.toFixed(6), longitude: point.lng.toFixed(6) }
                    : prev,
                )
              }
            />
            <details className="rounded-2xl border border-border px-3 py-2 text-sm">
              <summary className="cursor-pointer text-muted-foreground">
                Gelişmiş: koordinat ve Google Haritalar bağlantısı
              </summary>
              <div className="mt-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    aria-label="Enlem"
                    placeholder="Enlem (ör. 38.139300)"
                    inputMode="decimal"
                    value={form.latitude}
                    onChange={(event) => set("latitude", event.target.value)}
                  />
                  <Input
                    aria-label="Boylam"
                    placeholder="Boylam (ör. 41.001200)"
                    inputMode="decimal"
                    value={form.longitude}
                    onChange={(event) => set("longitude", event.target.value)}
                  />
                </div>
                <Input
                  aria-label="Google Haritalar bağlantısı"
                  placeholder="https://maps.app.goo.gl/…"
                  inputMode="url"
                  value={form.maps_url}
                  onChange={(event) => set("maps_url", event.target.value)}
                />
              </div>
            </details>
          </>
        )}
      </Section>

      <Section
        icon={<Clock className="size-4" />}
        title="Çalışma saatleri"
        hint="Bu saatler dışında sayfanızda “Şu an kapalı” yazar. Gece yarısını geçiyorsa kapanışı ertesi günün saati olarak girin (ör. 17:30 – 02:00)."
      >
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="vp-opens">Açılış</Label>
            <Input
              id="vp-opens"
              type="time"
              value={form.opens_at}
              onChange={(event) => set("opens_at", event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vp-closes">Kapanış</Label>
            <Input
              id="vp-closes"
              type="time"
              value={form.closes_at}
              onChange={(event) => set("closes_at", event.target.value)}
            />
          </div>
        </div>
      </Section>

      <Section
        icon={<Truck className="size-4" />}
        title="Sipariş ve teslimat"
        hint="Müşterinin sipariş verirken gördüğü kurallar."
      >
        <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-border bg-muted/40 px-3 py-2.5">
          <span className="text-sm">
            <span className="font-medium">Sadece yerinde hizmet</span>
            <span className="block text-xs text-muted-foreground">
              Dışarıya sipariş/teslimat yapmıyorum (kuaför, oto yıkama, usta vb.). Müşteriler
              sipariş veremez, sadece bilgi görür.
            </span>
          </span>
          <Switch
            checked={form.onsite_only}
            onCheckedChange={(checked) => set("onsite_only", checked)}
            aria-label="Sadece yerinde hizmet"
          />
        </label>
        {form.onsite_only ? null : (
          <>
            <div className="flex flex-wrap gap-2">
              {DELIVERY_TYPES.map((option) => (
                <button
                  key={option.slug}
                  type="button"
                  aria-pressed={form.delivery_type === option.slug}
                  onClick={() => set("delivery_type", option.slug)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                    form.delivery_type === option.slug
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "border-border"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {form.delivery_type === "gel_al" ? null : (
                <div className="space-y-1">
                  <Label htmlFor="vp-fee">Teslimat ücreti (₺)</Label>
                  <Input
                    id="vp-fee"
                    inputMode="decimal"
                    value={form.delivery_fee}
                    onChange={(event) => set("delivery_fee", event.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="vp-min">Minimum sepet (₺)</Label>
                <Input
                  id="vp-min"
                  inputMode="decimal"
                  value={form.min_order}
                  onChange={(event) => set("min_order", event.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="vp-minutes">Ortalama süre (dk)</Label>
                <Input
                  id="vp-minutes"
                  inputMode="numeric"
                  value={form.delivery_minutes}
                  onChange={(event) => set("delivery_minutes", event.target.value)}
                />
              </div>
            </div>
          </>
        )}
      </Section>

      <div className="sticky bottom-3 z-10 flex justify-end">
        <Button
          type="submit"
          size="lg"
          className="w-full rounded-full shadow-lg sm:w-auto"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Kaydediliyor…" : "Bilgileri kaydet"}
        </Button>
      </div>
    </form>
  );
}
