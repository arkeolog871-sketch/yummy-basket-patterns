import { useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Camera,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  ImageUp,
  Megaphone,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Store,
  Trash2,
} from "lucide-react";
import { toPublicErrorMessage } from "@/lib/public-error";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  deleteAdvertisement,
  listAdvertisements,
  setAdvertisementActive,
} from "@/lib/advertisements.functions";
import {
  emptyAdvertisementDraft,
  formatCtr,
  fromDatetimeLocalValue,
  isAdExpired,
  isAdScheduled,
  MAX_ADVERTISEMENTS,
  parsePublicBanner,
  postFounderBanner,
  toDatetimeLocalValue,
  type AdActionType,
  type Advertisement,
} from "@/lib/advertisements";
import { HeroBannerSlider } from "@/components/home/HeroBannerSlider";
import { AdPageView } from "@/components/ads/AdPageView";
import { BusinessPicker, type PickableBusiness } from "@/components/founder/BusinessPicker";
import { listAdminData } from "@/lib/founder.functions";
import { adPageTitle, type AdPageBusiness } from "@/lib/ad-page";
import { AdMedia } from "@/components/home/AdMedia";
import {
  adImageTooLargeMessage,
  adImageTypeRejectedMessage,
  extensionForAdMediaFile,
  isAdMediaFile,
  MAX_AD_IMAGE_MB,
  MAX_AD_MEDIA_BYTES,
} from "@/lib/upload-limits";
import { shrinkFileForUse } from "@/lib/image-resize";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const ACTION_LABELS: Record<AdActionType, string> = {
  phone: "Telefon",
  internal_route: "Uygulama içi adres",
  external_link: "Harici bağlantı",
  business: "İşletmeye git",
  ad_page: "Reklam sayfası",
};

/** Panelde seçilebilen dört tür (eski "uygulama içi adres" kayıtları düzenlenebilir kalır). */
const ACTION_TILES: Array<{ type: AdActionType; label: string; hint: string; icon: ReactNode }> = [
  {
    type: "phone",
    label: "Telefon ara",
    hint: "Reklamvereni arar",
    icon: <Phone className="size-5" />,
  },
  {
    type: "business",
    label: "İşletmeye git",
    hint: "Listeden seçilen işletme",
    icon: <Store className="size-5" />,
  },
  {
    type: "external_link",
    label: "Harici bağlantı",
    hint: "Web sitesi açılır",
    icon: <ExternalLink className="size-5" />,
  },
  {
    type: "ad_page",
    label: "Reklam sayfası",
    hint: "Açıklama ve düğmelerle",
    icon: <FileText className="size-5" />,
  },
];

type AdminBusiness = PickableBusiness & Omit<AdPageBusiness, "id" | "name" | "slug" | "category">;

type Draft = ReturnType<typeof emptyAdvertisementDraft> & { id?: string };

function toDraft(ad?: Advertisement | null): Draft {
  if (!ad) return emptyAdvertisementDraft();
  const {
    id,
    title,
    client_name,
    client_phone,
    image_url,
    action_type,
    action_value,
    business_id,
    page_title,
    page_body,
    page_phone,
    page_whatsapp,
    page_website,
    display_order,
    is_active,
    start_date,
    end_date,
  } = ad;
  return {
    id,
    title,
    client_name,
    client_phone,
    image_url,
    action_type,
    action_value,
    business_id,
    page_title,
    page_body,
    page_phone,
    page_whatsapp,
    page_website,
    display_order,
    is_active,
    start_date,
    end_date,
  };
}

export function AdsPanel() {
  const { isFounder } = useSiteSettings();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const listFn = useServerFn(listAdvertisements);
  const toggleFn = useServerFn(setAdvertisementActive);
  const deleteFn = useServerFn(deleteAdvertisement);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const localPreviewRef = useRef("");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyAdvertisementDraft());
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [localPreview, setLocalPreview] = useState("");
  const [pickedName, setPickedName] = useState("");

  const query = useQuery({
    queryKey: ["founder-advertisements"],
    enabled: isFounder,
    queryFn: () => listFn(),
    retry: false,
  });

  const liveBannersQuery = useQuery({
    queryKey: ["public-banners"],
    enabled: isFounder,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_active_banners");
      if (error) throw new Error(error.message);
      return (Array.isArray(data) ? data : [])
        .map(parsePublicBanner)
        .filter((item) => item != null);
    },
    retry: false,
  });

  const items = query.data?.items ?? [];

  // İşletme seçici için: panelin genel işletme listesiyle aynı önbellek.
  const fetchAdminData = useServerFn(listAdminData);
  const adminData = useQuery({
    queryKey: ["admin-data"],
    queryFn: () => fetchAdminData(),
    enabled: isFounder,
  });
  const businesses = useMemo(
    () => (adminData.data?.businesses ?? []) as unknown as AdminBusiness[],
    [adminData.data?.businesses],
  );
  const businessName = (id: string | null) =>
    id ? (businesses.find((business) => business.id === id)?.name ?? "Seçili işletme") : "—";

  const toggleMutation = useMutation({
    mutationFn: (input: { id: string; is_active: boolean }) => toggleFn({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["founder-advertisements"] });
      void queryClient.invalidateQueries({ queryKey: ["public-banners"] });
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Reklam silindi");
      void queryClient.invalidateQueries({ queryKey: ["founder-advertisements"] });
      void queryClient.invalidateQueries({ queryKey: ["public-banners"] });
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  function clearLocalPreview() {
    if (localPreviewRef.current) URL.revokeObjectURL(localPreviewRef.current);
    localPreviewRef.current = "";
    setLocalPreview("");
  }

  function resetMedia() {
    setFile(null);
    setPickedName("");
    clearLocalPreview();
  }

  async function onPickFile(picked: File) {
    // Reklam kartta ~300–550 piksel gösteriliyor; 1600×900 yüklenen görseller
    // küçültülür (video ve desteklenmeyen biçimler aynen kalır).
    const next = await shrinkFileForUse(picked, "banner");
    if (!isAdMediaFile(next)) {
      toast.error(adImageTypeRejectedMessage());
      return;
    }
    if (next.size > MAX_AD_MEDIA_BYTES) {
      toast.error(adImageTooLargeMessage());
      return;
    }
    const extension = extensionForAdMediaFile(next);
    if (!extension) {
      toast.error(adImageTypeRejectedMessage());
      return;
    }
    if (extension === "heic" || extension === "heif") {
      toast.message("HEIC bazı tarayıcılarda görünmez; mümkünse JPEG veya PNG seçin");
    }
    clearLocalPreview();
    setFile(next);
    setPickedName(next.name || "görsel");
    const blobUrl = URL.createObjectURL(next);
    localPreviewRef.current = blobUrl;
    setLocalPreview(blobUrl);
    setDraft((prev) => ({ ...prev, image_url: "" }));
  }

  function openGalleryPicker() {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = "";
    input.click();
  }

  function openCameraPicker() {
    const input = cameraInputRef.current;
    if (!input) return;
    input.value = "";
    input.click();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    event.target.value = "";
    if (next) void onPickFile(next);
  }

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    // Veritabanı kısıtı başlığı zorunlu tutuyor (advertisements_title_len).
    const title = draft.title.trim();
    if (!title) {
      toast.error("Başlık girin");
      return;
    }
    if (!file && !draft.image_url.trim()) {
      toast.error("Galeriden bir görsel veya video seçin");
      return;
    }
    if (draft.action_type === "business" && !draft.business_id) {
      toast.error("Listeden bir işletme seçin");
      return;
    }
    if (draft.action_type === "ad_page" && !draft.page_title.trim()) {
      toast.error("Reklam sayfası için bir başlık girin");
      return;
    }
    if (loading) return;

    setLoading(true);
    try {
      const form = new FormData();
      if (draft.id) form.set("id", draft.id);
      form.set("title", title);
      form.set("client_name", draft.client_name);
      form.set("client_phone", draft.client_phone);
      form.set("image_url", draft.image_url.trim());
      form.set("action_type", draft.action_type);
      form.set(
        "action_value",
        draft.action_type === "business" ? (draft.business_id ?? "") : draft.action_value,
      );
      form.set("business_id", draft.business_id ?? "");
      form.set("page_title", draft.page_title);
      form.set("page_body", draft.page_body);
      form.set("page_phone", draft.page_phone);
      form.set("page_whatsapp", draft.page_whatsapp);
      form.set("page_website", draft.page_website);
      form.set("display_order", String(draft.display_order));
      form.set("is_active", draft.is_active ? "true" : "false");
      form.set("start_date", draft.start_date);
      form.set("end_date", draft.end_date);
      if (file) form.set("file", file, file.name || "reklam");

      const saved = await postFounderBanner(form, session?.access_token);
      if (saved.publicUrl) {
        setDraft((prev) => ({ ...prev, image_url: saved.publicUrl }));
      }
      toast.success("Reklam kaydedildi");
      resetMedia();
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["founder-advertisements"] });
      void queryClient.invalidateQueries({ queryKey: ["public-banners"] });
    } catch (error) {
      toast.error(toPublicErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const tablePreview = useMemo(
    () =>
      items
        .filter((ad) => ad.is_active && !isAdExpired(ad) && !isAdScheduled(ad) && ad.image_url)
        .map((ad) => ({
          id: ad.id,
          title: ad.title,
          image_url: ad.image_url,
          action_type: ad.action_type,
          action_value: ad.action_value,
          display_order: ad.display_order,
        })),
    [items],
  );
  const livePreview =
    liveBannersQuery.data && liveBannersQuery.data.length > 0
      ? liveBannersQuery.data
      : tablePreview;

  if (!isFounder) {
    return (
      <div className="rounded-3xl border border-border bg-card p-6">
        <h2 className="text-xl">Reklam yönetimi</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Kayan reklam panosunu yalnızca sayfa yöneticisi hesaplar düzenleyebilir.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="size-4 text-primary" />
              <h2 className="text-xl">Kayan reklam / banner</h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Galeriden seçilen görsel veya video `banners` kovasına yüklenir ve reklam kaydı
              yazılır. Ana sayfa yayındaki slaytları gösterir. En fazla {MAX_ADVERTISEMENTS} kayıt
              önerilir.
            </p>
          </div>
          <Button
            type="button"
            className="rounded-full"
            onClick={() => {
              resetMedia();
              setDraft(emptyAdvertisementDraft());
              setOpen(true);
            }}
          >
            <Plus className="size-4" />
            Reklam ekle
          </Button>
        </div>

        {livePreview.length > 0 ? (
          <div className="mt-5">
            <p className="mb-2 text-sm font-medium">Canlı önizleme (yayındaki slaytlar)</p>
            <HeroBannerSlider banners={livePreview} preview />
          </div>
        ) : (
          <p className="mt-5 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Şu an yayında slayt yok. Tarih aralığı içinde ve aktif olanlar ana sayfada görünür.
          </p>
        )}
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Reklam</TableHead>
              <TableHead>Esnaf</TableHead>
              <TableHead>Aksiyon</TableHead>
              <TableHead>Tarih</TableHead>
              <TableHead className="text-right">Gösterim</TableHead>
              <TableHead className="text-right">Tıklama</TableHead>
              <TableHead className="text-right">CTR</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                  {query.isLoading
                    ? "Yükleniyor…"
                    : query.isError
                      ? toPublicErrorMessage(query.error)
                      : "Henüz reklam yok."}
                </TableCell>
              </TableRow>
            ) : (
              items.map((ad) => {
                const expired = isAdExpired(ad);
                const scheduled = isAdScheduled(ad);
                return (
                  <TableRow key={ad.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-20 overflow-hidden rounded-lg border bg-muted">
                          {ad.image_url ? (
                            <AdMedia src={ad.image_url} className="size-full object-cover" />
                          ) : null}
                        </div>
                        <div>
                          <p className="font-medium">{ad.title}</p>
                          <p className="text-[11px] text-muted-foreground">
                            sıra {ad.display_order}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p>{ad.client_name || "—"}</p>
                      <p className="text-[11px] text-muted-foreground">{ad.client_phone || ""}</p>
                    </TableCell>
                    <TableCell>
                      <p>{ACTION_LABELS[ad.action_type]}</p>
                      <p className="max-w-[140px] truncate text-[11px] text-muted-foreground">
                        {ad.action_type === "business"
                          ? businessName(ad.business_id)
                          : ad.action_type === "ad_page"
                            ? ad.page_title || "—"
                            : ad.action_value}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">
                      <p>{new Date(ad.start_date).toLocaleString("tr-TR")}</p>
                      <p className="text-muted-foreground">
                        {new Date(ad.end_date).toLocaleString("tr-TR")}
                      </p>
                      {expired ? (
                        <span className="mt-1 inline-flex rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                          Süresi doldu
                        </span>
                      ) : scheduled ? (
                        <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold">
                          Zamanlandı
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right font-medium">{ad.impression_count}</TableCell>
                    <TableCell className="text-right font-medium">{ad.click_count}</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatCtr(ad.impression_count, ad.click_count)}
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={ad.is_active && !expired}
                        disabled={expired || toggleMutation.isPending}
                        onCheckedChange={(is_active) =>
                          toggleMutation.mutate({ id: ad.id, is_active })
                        }
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            resetMedia();
                            setDraft(toDraft(ad));
                            setOpen(true);
                          }}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => {
                            if (window.confirm("Bu reklam silinsin mi?"))
                              deleteMutation.mutate(ad.id);
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog
        modal={false}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) resetMedia();
        }}
      >
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{draft.id ? "Reklamı düzenle" : "Yeni reklam"}</DialogTitle>
          </DialogHeader>
          <AdForm
            draft={draft}
            setDraft={setDraft}
            previewSrc={localPreview || draft.image_url}
            loading={loading}
            pickedName={pickedName}
            onPickClick={openGalleryPicker}
            onCameraClick={openCameraPicker}
            onSubmit={handleUpload}
            businesses={businesses}
            businessesLoading={adminData.isLoading}
          />
        </DialogContent>
      </Dialog>
      <input
        id="founder-ad-media-file"
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        style={{ display: "none" }}
        onChange={handleFileChange}
      />
      <input
        id="founder-ad-media-camera"
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        onChange={handleFileChange}
      />
    </div>
  );
}

function AdForm({
  draft,
  setDraft,
  previewSrc,
  loading,
  pickedName,
  onPickClick,
  onCameraClick,
  onSubmit,
  businesses,
  businessesLoading,
}: {
  businesses: AdminBusiness[];
  businessesLoading: boolean;
  draft: Draft;
  setDraft: (next: Draft) => void;
  previewSrc: string;
  loading: boolean;
  pickedName: string;
  onPickClick: () => void;
  onCameraClick: () => void;
  onSubmit: (e: FormEvent) => void | Promise<void>;
}) {
  const patch = (partial: Partial<Draft>) => setDraft({ ...draft, ...partial });
  const [showPreview, setShowPreview] = useState(false);
  function chooseAction(type: AdActionType) {
    if (type === draft.action_type) return;
    const next: Partial<Draft> = { action_type: type };
    // Tür değişince eski hedef taşınmaz (telefon numarası bağlantı sanılmasın).
    if (type === "phone") next.action_value = draft.client_phone;
    if (type === "external_link") next.action_value = "";
    if (type === "ad_page") {
      // İlk açılışta bilinenle doldur: başlık ve reklamveren telefonu.
      if (!draft.page_title.trim()) {
        const title = draft.title.trim();
        next.page_title = /\p{L}|\p{N}/u.test(title) ? title : "";
      }
      if (!draft.page_phone.trim()) next.page_phone = draft.client_phone;
    }
    patch(next);
  }
  const linked = draft.business_id
    ? (businesses.find((business) => business.id === draft.business_id) ?? null)
    : null;
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        void onSubmit(event);
      }}
    >
      <div>
        <Label htmlFor="ad-title">Başlık</Label>
        <Input
          id="ad-title"
          value={draft.title}
          maxLength={120}
          required
          onChange={(event) => patch({ title: event.target.value })}
          className="mt-1"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Görselin üzerine yazı olarak basılır. Altyazı istemiyorsanız tek bir nokta (.) yazın;
          anasayfada gösterilmez.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="ad-client">Advertisör / esnaf adı</Label>
          <Input
            id="ad-client"
            value={draft.client_name}
            maxLength={80}
            onChange={(event) => patch({ client_name: event.target.value })}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="ad-phone">Esnaf telefonu</Label>
          <Input
            id="ad-phone"
            value={draft.client_phone}
            inputMode="tel"
            onChange={(event) => patch({ client_phone: event.target.value })}
            className="mt-1"
          />
        </div>
      </div>
      <div>
        <Label htmlFor="ad-media-pick">
          Görsel veya video (PNG, JPEG, MP4, MOV, WEBM… en fazla {MAX_AD_IMAGE_MB} MB, 16:9 veya
          3:1)
        </Label>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          <div className="h-16 w-28 overflow-hidden rounded-xl border bg-muted">
            {previewSrc ? (
              <AdMedia src={previewSrc} className="size-full object-cover" active />
            ) : null}
          </div>
          <Button id="ad-media-pick" type="button" className="rounded-full" onClick={onPickClick}>
            <ImageUp className="size-4" />
            {loading ? "Yükleniyor…" : "Galeriden seç"}
          </Button>
          <Button type="button" variant="outline" className="rounded-full" onClick={onCameraClick}>
            <Camera className="size-4" />
            Kamera ile çek
          </Button>
        </div>
        {pickedName || previewSrc ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {pickedName ? `${pickedName} seçildi. Kaydet ile yüklenecek.` : "Görsel hazır."}
          </p>
        ) : null}
      </div>
      <div>
        <p className="text-sm font-medium">Reklama dokununca</p>
        <div
          className="mt-2 grid grid-cols-2 gap-2"
          role="radiogroup"
          aria-label="Reklama dokununca"
        >
          {ACTION_TILES.map((tile) => {
            const active = draft.action_type === tile.type;
            return (
              <button
                key={tile.type}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`ad-action-tile-${tile.type}`}
                onClick={() => chooseAction(tile.type)}
                className={`relative flex flex-col gap-1 rounded-2xl border p-3 text-left transition ${
                  active
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border bg-card hover:bg-muted/60"
                }`}
              >
                {active ? (
                  <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="size-3" />
                  </span>
                ) : null}
                <span className={active ? "text-primary" : "text-muted-foreground"}>
                  {tile.icon}
                </span>
                <span className="text-sm font-semibold">{tile.label}</span>
                <span className="text-[11px] leading-tight text-muted-foreground">{tile.hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      {draft.action_type === "internal_route" ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-border p-3">
          <p className="text-xs text-muted-foreground">
            Bu reklam uygulama içi bir adrese gidiyor. İsterseniz yukarıdan yeni bir seçenek seçin;
            ya da adresi burada düzenleyin.
          </p>
          <Input
            id="ad-target"
            value={draft.action_value}
            placeholder="/restoranlar"
            onChange={(event) => patch({ action_value: event.target.value })}
          />
        </div>
      ) : null}

      {draft.action_type === "phone" ? (
        <div>
          <Label htmlFor="ad-target">Aranacak telefon</Label>
          <Input
            id="ad-target"
            value={draft.action_value}
            inputMode="tel"
            placeholder="0532 000 00 00"
            onChange={(event) => patch({ action_value: event.target.value })}
            className="mt-1"
          />
        </div>
      ) : null}

      {draft.action_type === "external_link" ? (
        <div>
          <Label htmlFor="ad-target">Web adresi</Label>
          <Input
            id="ad-target"
            value={draft.action_value}
            inputMode="url"
            placeholder="https://"
            onChange={(event) => patch({ action_value: event.target.value })}
            className="mt-1"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Uygulamanın kendi sayfası yazılırsa (ör.
            https://uygulamamcebimde.online/isletme-basvuru) uygulamanın içinde açılır.
          </p>
        </div>
      ) : null}

      {draft.action_type === "business" ? (
        <div>
          <Label>İşletme</Label>
          <div className="mt-1">
            <BusinessPicker
              businesses={businesses}
              loading={businessesLoading}
              value={draft.business_id}
              onChange={(id) => patch({ business_id: id, action_value: id ?? "" })}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Reklama dokunan müşteri bu işletmenin sayfasına gider.
          </p>
        </div>
      ) : null}

      {draft.action_type === "ad_page" ? (
        <div className="space-y-4 rounded-2xl border border-dashed border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Reklam sayfası
            </p>
            <button
              type="button"
              data-testid="ad-page-preview-toggle"
              onClick={() => setShowPreview((value) => !value)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary"
            >
              {showPreview ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              {showPreview ? "Önizlemeyi kapat" : "Sayfayı önizle"}
            </button>
          </div>
          {showPreview ? (
            <div className="rounded-2xl border border-border bg-background p-3">
              <AdPageView
                preview
                ad={{
                  id: draft.id ?? "onizleme",
                  title: adPageTitle(draft),
                  body: draft.page_body,
                  image_url: previewSrc,
                  end_date: draft.end_date,
                  phone: draft.page_phone,
                  whatsapp: draft.page_whatsapp,
                  website: draft.page_website,
                  business: linked
                    ? {
                        id: linked.id,
                        name: linked.name,
                        slug: linked.slug,
                        category: linked.category,
                        cover_image_url: linked.cover_image_url,
                        logo_url: linked.logo_url ?? null,
                        address: linked.address,
                        district: linked.district,
                        city: linked.city,
                        latitude: linked.latitude,
                        longitude: linked.longitude,
                        maps_url: linked.maps_url,
                        mobile_service: linked.mobile_service,
                        opens_at: linked.opens_at,
                        closes_at: linked.closes_at,
                        is_open_manual: linked.is_open_manual,
                      }
                    : null,
                }}
              />
            </div>
          ) : null}
          <div>
            <Label htmlFor="ad-page-title">Sayfa başlığı</Label>
            <Input
              id="ad-page-title"
              value={draft.page_title}
              maxLength={120}
              placeholder="Örn. Kış sezonu indirimi"
              onChange={(event) => patch({ page_title: event.target.value })}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="ad-page-body">Açıklama</Label>
            <Textarea
              id="ad-page-body"
              value={draft.page_body}
              maxLength={2000}
              rows={4}
              placeholder="Kampanyanın ayrıntıları, geçerlilik koşulları…"
              onChange={(event) => patch({ page_body: event.target.value })}
              className="mt-1"
            />
          </div>
          <div>
            <Label>Bağlı işletme (isteğe bağlı)</Label>
            <div className="mt-1">
              <BusinessPicker
                businesses={businesses}
                loading={businessesLoading}
                value={draft.business_id}
                allowClear
                onChange={(id) => patch({ business_id: id })}
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Sayfada işletme kartı ve "İşletmeye git" düğmesi çıkar; yol tarifi işletmenin
              konumundan alınır.
            </p>
          </div>
          <div>
            <p className="text-sm font-medium">
              Düğmeler{" "}
              <span className="font-normal text-muted-foreground">(boş bırakılan gösterilmez)</span>
            </p>
            <div className="mt-2 space-y-2">
              <label className="flex items-center gap-2">
                <span className="flex w-28 shrink-0 items-center gap-1.5 text-sm">
                  <Phone className="size-4 text-primary" /> Ara
                </span>
                <Input
                  value={draft.page_phone}
                  inputMode="tel"
                  placeholder="0532 000 00 00"
                  onChange={(event) => patch({ page_phone: event.target.value })}
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="flex w-28 shrink-0 items-center gap-1.5 text-sm">
                  <MessageCircle className="size-4 text-primary" /> WhatsApp
                </span>
                <Input
                  value={draft.page_whatsapp}
                  inputMode="tel"
                  placeholder="0532 000 00 00"
                  onChange={(event) => patch({ page_whatsapp: event.target.value })}
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="flex w-28 shrink-0 items-center gap-1.5 text-sm">
                  <Globe className="size-4 text-primary" /> Web sitesi
                </span>
                <Input
                  value={draft.page_website}
                  inputMode="url"
                  placeholder="https://"
                  onChange={(event) => patch({ page_website: event.target.value })}
                />
              </label>
              <p className="text-xs text-muted-foreground">
                Yol tarifi düğmesi, bağlı işletmenin kayıtlı konumu varsa kendiliğinden çıkar.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="ad-start">Yayın başlangıcı</Label>
          <Input
            id="ad-start"
            type="datetime-local"
            value={toDatetimeLocalValue(draft.start_date)}
            onChange={(event) => patch({ start_date: fromDatetimeLocalValue(event.target.value) })}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="ad-end">Yayın bitişi</Label>
          <Input
            id="ad-end"
            type="datetime-local"
            value={toDatetimeLocalValue(draft.end_date)}
            onChange={(event) => patch({ end_date: fromDatetimeLocalValue(event.target.value) })}
            className="mt-1"
          />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="ad-order">Gösterim sırası</Label>
          <Input
            id="ad-order"
            type="number"
            min={0}
            max={9999}
            value={draft.display_order}
            onChange={(event) => patch({ display_order: Number(event.target.value) || 0 })}
            className="mt-1"
          />
        </div>
        <div className="flex items-end justify-between rounded-xl border px-3 py-2">
          <div>
            <p className="text-sm font-medium">Yayında</p>
            <p className="text-[11px] text-muted-foreground">Tarihi dolanlar otomatik pasif</p>
          </div>
          <Switch checked={draft.is_active} onCheckedChange={(is_active) => patch({ is_active })} />
        </div>
      </div>
      <Button type="submit" className="w-full rounded-full">
        {loading ? "Kaydediliyor…" : "Kaydet"}
      </Button>
    </form>
  );
}
