import { useState } from "react";
import { Check, Search, Store, X } from "lucide-react";
import { Input } from "@/components/ui/input";

export type PickableBusiness = {
  id: string;
  name: string;
  category: string;
  slug: string;
  is_active: boolean;
  cover_image_url: string | null;
  logo_url?: string | null;
};

function matches(business: PickableBusiness, needle: string) {
  const value = needle.toLocaleLowerCase("tr");
  return (
    business.name.toLocaleLowerCase("tr").includes(value) ||
    business.category.toLocaleLowerCase("tr").includes(value) ||
    business.slug.toLocaleLowerCase("tr").includes(value)
  );
}

function Thumb({ business }: { business: PickableBusiness }) {
  const src = business.logo_url || business.cover_image_url;
  return src ? (
    <img
      src={src}
      alt=""
      width={40}
      height={40}
      className="size-10 shrink-0 rounded-lg object-cover"
    />
  ) : (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
      <Store className="size-4" />
    </span>
  );
}

/**
 * İşletme seçici: adres (slug) ezberlemek yerine adını yazıp listeden seçmek.
 * Seçiliyken kart olarak görünür; "Değiştir" ile yeniden aranır.
 */
export function BusinessPicker({
  businesses,
  value,
  onChange,
  allowClear = false,
  loading = false,
}: {
  businesses: PickableBusiness[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** İsteğe bağlı seçimde "Kaldır" düğmesi. */
  allowClear?: boolean;
  loading?: boolean;
}) {
  const [term, setTerm] = useState("");
  const [searching, setSearching] = useState(false);
  const selected = value ? (businesses.find((business) => business.id === value) ?? null) : null;

  if (selected && !searching) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/5 px-3 py-2.5">
        <Thumb business={selected} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{selected.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {selected.category}
            {selected.is_active ? "" : " · gizli (reklam ana sayfaya gider)"}
          </span>
        </span>
        <button
          type="button"
          onClick={() => {
            setTerm("");
            setSearching(true);
          }}
          className="text-xs font-medium text-primary"
        >
          Değiştir
        </button>
        {allowClear ? (
          <button
            type="button"
            aria-label="İşletme bağlantısını kaldır"
            onClick={() => onChange(null)}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>
    );
  }

  const needle = term.trim();
  const results = needle ? businesses.filter((business) => matches(business, needle)) : [];

  return (
    <div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={term}
          autoFocus={searching}
          onChange={(event) => setTerm(event.target.value)}
          placeholder={loading ? "İşletmeler yükleniyor…" : "İşletme adını yazın"}
          aria-label="Bağlanacak işletmeyi ara"
          className="pl-9"
        />
      </div>
      {needle ? (
        results.length === 0 ? (
          <p className="mt-2 px-1 text-xs text-muted-foreground">Eşleşen işletme yok.</p>
        ) : (
          <ul className="mt-2 max-h-64 overflow-y-auto rounded-2xl border border-border bg-card">
            {results.slice(0, 20).map((business) => (
              <li key={business.id} className="border-b border-border/60 last:border-0">
                <button
                  type="button"
                  data-testid="business-picker-option"
                  onClick={() => {
                    onChange(business.id);
                    setSearching(false);
                    setTerm("");
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60"
                >
                  <Thumb business={business} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{business.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {business.category}
                      {business.is_active ? "" : " · gizli"}
                    </span>
                  </span>
                  {business.id === value ? <Check className="size-4 text-primary" /> : null}
                </button>
              </li>
            ))}
          </ul>
        )
      ) : searching && selected ? (
        <button
          type="button"
          onClick={() => setSearching(false)}
          className="mt-2 px-1 text-xs font-medium text-primary"
        >
          Vazgeç ({selected.name} kalsın)
        </button>
      ) : null}
    </div>
  );
}
