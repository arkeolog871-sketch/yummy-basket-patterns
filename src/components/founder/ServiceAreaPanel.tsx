import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { toPublicErrorMessage } from "@/lib/public-error";
import { MapPin, Pencil, Plus, RefreshCw, ShieldAlert, ShieldCheck, Trash2, Upload } from "lucide-react";
import { locationMatchesRegion } from "@/lib/application-region";
import {
  batchDistrictBoundaries,
  boundaryFileSource,
  boundarySourceLabel,
  boundaryPickMessage,
  boundaryProblemMessage,
  checkBoundaryGeometry,
  extractDistrictBoundaries,
  normalizeBoundaryGeometry,
  pickBoundaryFeature,
} from "@/lib/official-boundary";
import {
  listOfficialBoundaries,
  refreshOfficialBoundary,
  uploadOfficialBoundary,
  uploadOfficialBoundaryBatch,
} from "@/lib/official-region.functions";
import { useServiceAreas, type ServiceArea } from "@/hooks/useTaxonomy";
import { saveServiceArea, deleteServiceArea } from "@/lib/taxonomy.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const emptyForm = { city: "", district: "", position: 0, is_active: true };

export function ServiceAreaPanel() {
  const { areas } = useServiceAreas({ includeHidden: true });
  const queryClient = useQueryClient();
  const save = useServerFn(saveServiceArea);
  const remove = useServerFn(deleteServiceArea);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const listBoundaries = useServerFn(listOfficialBoundaries);
  const uploadBoundary = useServerFn(uploadOfficialBoundary);
  const refreshBoundary = useServerFn(refreshOfficialBoundary);
  const uploadBatch = useServerFn(uploadOfficialBoundaryBatch);
  const countryInput = useRef<HTMLInputElement>(null);
  const [countryProgress, setCountryProgress] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<ServiceArea | null>(null);

  const boundaries = useQuery({
    queryKey: ["official-boundaries"],
    queryFn: () => listBoundaries(),
    retry: false,
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["service-areas"] });
    void queryClient.invalidateQueries({ queryKey: ["official-boundaries"] });
  }

  function boundaryOf(area: ServiceArea) {
    return (boundaries.data ?? []).find((item) => locationMatchesRegion(item, area) === true);
  }

  const uploadMutation = useMutation({
    mutationFn: async ({ area, file }: { area: ServiceArea; file: File }) => {
      let payload: unknown;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        throw new Error("Dosya okunamadı. GeoJSON (.geojson ya da .json) biçiminde olmalı.");
      }
      const picked = pickBoundaryFeature(payload, area);
      if (!picked.ok) throw new Error(boundaryPickMessage(picked.reason));
      const geometry = normalizeBoundaryGeometry(picked.geometry);
      if (!geometry) throw new Error(boundaryProblemMessage("invalid_geometry"));
      const problem = checkBoundaryGeometry(geometry);
      if (problem === "too_many_points" || problem === "too_large") {
        throw new Error(boundaryProblemMessage(problem));
      }
      return uploadBoundary({
        data: { areaId: area.id, geometryJson: JSON.stringify(geometry), fileName: file.name },
      });
    },
    onSuccess: (result) => {
      toast.success(
        result.total > 0
          ? `Resmî sınır kaydedildi. Bölgedeki konumlu ${result.total} işletmenin ${result.inside} tanesi sınırın içinde.`
          : "Resmî sınır kaydedildi.",
      );
      refresh();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const countryMutation = useMutation({
    mutationFn: async (file: File) => {
      setCountryProgress("Dosya okunuyor…");
      let payload: unknown;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        throw new Error("Dosya okunamadı. GeoJSON (.geojson ya da .json) biçiminde olmalı.");
      }
      const extraction = extractDistrictBoundaries(payload);
      if (extraction.items.length === 0) {
        throw new Error(
          extraction.unnamed > 0
            ? "Dosyadaki sınırlarda il ve ilçe adı okunamadı. İlçe sınırı katmanını öznitelikleriyle birlikte indirin."
            : "Dosyada geçerli ilçe sınırı bulunamadı. Enlem/boylam (EPSG:4326) biçiminde GeoJSON olmalı.",
        );
      }
      const source = boundaryFileSource(payload);
      const batches = batchDistrictBoundaries(extraction.items, 2_500_000);
      let saved = 0;
      let skipped = extraction.unnamed + extraction.invalid;
      let done = 0;
      for (const [index, items] of batches.entries()) {
        const result = await uploadBatch({
          data: {
            fileName: file.name,
            source,
            batchIndex: index,
            totalDistricts: extraction.items.length,
            items,
          },
        });
        saved += result.saved;
        skipped += result.skipped;
        done += items.length;
        setCountryProgress(`${done} / ${extraction.items.length} ilçe yüklendi…`);
      }
      return { saved, skipped };
    },
    onSuccess: (result) => {
      toast.success(
        result.skipped > 0
          ? `${result.saved} ilçenin sınırı kaydedildi; ${result.skipped} sınır okunamadığı için atlandı.`
          : `${result.saved} ilçenin sınırı kaydedildi.`,
      );
      refresh();
    },
    onError: (error: Error) => {
      toast.error(toPublicErrorMessage(error));
      refresh();
    },
    onSettled: () => setCountryProgress(null),
  });

  const midasMutation = useMutation({
    mutationFn: (area: ServiceArea) => refreshBoundary({ data: { areaId: area.id } }),
    onSuccess: (result) => {
      if (result.saved) {
        toast.success("Resmî sınır MİDAS'tan alındı ve kaydedildi.");
        refresh();
      } else {
        toast.error("MİDAS şu an yanıt vermiyor. Sınırı resmî dosyadan yükleyebilirsiniz.");
      }
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          ...(editingId ? { id: editingId } : {}),
          city: form.city,
          district: form.district,
          position: Number(form.position),
          is_active: form.is_active,
        },
      }),
    onSuccess: () => {
      toast.success(editingId ? "Bölge güncellendi" : "Bölge eklendi");
      setEditingId(null);
      setForm(emptyForm);
      refresh();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Bölge kaldırıldı");
      refresh();
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  function startEdit(area: ServiceArea) {
    setEditingId(area.id);
    setForm({
      city: area.city,
      district: area.district,
      position: area.position,
      is_active: area.is_active,
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <form
        className="space-y-4 rounded-3xl border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate();
        }}
      >
        <p className="text-sm font-semibold">
          {editingId ? "Bölgeyi düzenle" : "Yeni teslimat bölgesi"}
        </p>
        <div>
          <Label htmlFor="area-city">İl</Label>
          <Input
            id="area-city"
            className="mt-1.5"
            required
            value={form.city}
            onChange={(event) => setForm({ ...form, city: event.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="area-district">İlçe / bölge</Label>
          <Input
            id="area-district"
            className="mt-1.5"
            required
            value={form.district}
            onChange={(event) => setForm({ ...form, district: event.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="area-position">Sıra</Label>
          <Input
            id="area-position"
            type="number"
            min={0}
            className="mt-1.5"
            value={form.position}
            onChange={(event) => setForm({ ...form, position: Number(event.target.value) })}
          />
        </div>
        <div className="flex items-center justify-between rounded-2xl border border-border p-3">
          <span className="text-sm">Hizmet veriliyor</span>
          <Switch
            checked={form.is_active}
            onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" className="rounded-full" disabled={saveMutation.isPending}>
            <Plus className="size-4" /> {editingId ? "Kaydet" : "Ekle"}
          </Button>
          {editingId ? (
            <Button
              type="button"
              variant="ghost"
              className="rounded-full"
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm);
              }}
            >
              Vazgeç
            </Button>
          ) : null}
        </div>
      </form>

      <div className="overflow-hidden rounded-3xl border border-border bg-card">
        <input
          ref={fileInput}
          type="file"
          accept=".geojson,.json,application/geo+json,application/json"
          className="hidden"
          data-testid="official-boundary-file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            const area = uploadTarget.current;
            event.target.value = "";
            if (file && area) uploadMutation.mutate({ area, file });
          }}
        />
        <p className="border-b border-border/60 p-4 text-xs text-muted-foreground">
          Başvurulardaki konum, burada kayıtlı ilçe sınırıyla doğrulanır; MİDAS servisi
          yanıt vermese de çalışır. Sınırı kayıtlı olmayan bölgede konumlu başvuru alınmaz.
          Sınır dosyası enlem/boylam (GeoJSON, EPSG:4326) biçiminde olmalı; her sınırın kaynağı
          aşağıda yazar. OpenStreetMap kaynaklı sınırlar resmî kurum verisi değildir (©
          OpenStreetMap katkıcıları, ODbL).
        </p>
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4"
          data-testid="official-boundary-country"
        >
          <input
            ref={countryInput}
            type="file"
            accept=".geojson,.json,application/geo+json,application/json"
            className="hidden"
            data-testid="official-boundary-country-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) countryMutation.mutate(file);
            }}
          />
          <div className="min-w-0">
            <p className="font-medium">Bütün Türkiye ilçe sınırları</p>
            <p className="text-xs text-muted-foreground">
              {countryProgress ??
                (boundaries.isPending
                  ? "Kayıt durumu okunuyor…"
                  : `${boundaries.data?.length ?? 0} ilçenin sınırı kayıtlı (il merkezleri ve diğer ilçeler, ülkede 973 ilçe).`)}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            disabled={countryMutation.isPending}
            onClick={() => countryInput.current?.click()}
          >
            <Upload className="size-4" /> Ülke dosyasını yükle
          </Button>
        </div>
        {areas.map((area) => (
          <div
            key={area.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4 last:border-0"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-warm text-warm-foreground">
                <MapPin className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {area.district}, {area.city}
                  {area.is_active ? null : (
                    <span className="ml-2 text-xs text-muted-foreground">(kapalı)</span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">sıra {area.position}</p>
                {(() => {
                  const boundary = boundaryOf(area);
                  if (boundaries.isPending) return null;
                  return boundary ? (
                    <p
                      className="mt-1 flex items-center gap-1 text-xs text-foreground"
                      data-testid="official-boundary-status"
                    >
                      <ShieldCheck className="size-3.5 shrink-0 text-primary" />
                      Sınır kayıtlı · {boundarySourceLabel(boundary.source)} ·{" "}
                      {new Date(boundary.loadedAt).toLocaleDateString("tr-TR")}
                    </p>
                  ) : (
                    <p
                      className="mt-1 flex items-center gap-1 text-xs font-medium text-destructive"
                      data-testid="official-boundary-status"
                    >
                      <ShieldAlert className="size-3.5 shrink-0" />
                      Sınır kayıtlı değil
                    </p>
                  );
                })()}
              </div>
            </div>
            <div className="flex gap-1">
              <Button
                size="icon"
                variant="outline"
                className="rounded-full"
                aria-label="Resmî sınır dosyası yükle"
                title="Resmî sınır dosyası yükle"
                disabled={uploadMutation.isPending}
                onClick={() => {
                  uploadTarget.current = area;
                  fileInput.current?.click();
                }}
              >
                <Upload className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="rounded-full"
                aria-label="Resmî sınırı MİDAS'tan al"
                title="Resmî sınırı MİDAS'tan al"
                disabled={midasMutation.isPending}
                onClick={() => midasMutation.mutate(area)}
              >
                <RefreshCw className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="rounded-full"
                aria-label="Düzenle"
                onClick={() => startEdit(area)}
              >
                <Pencil className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="rounded-full"
                aria-label="Sil"
                onClick={() => deleteMutation.mutate(area.id)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
