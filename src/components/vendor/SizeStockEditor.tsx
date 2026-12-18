import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MAX_SIZES, MAX_SIZE_LABEL, SIZE_PRESETS, cleanSizeLabel } from "@/lib/product-sizes";

/** Formdaki beden satırı; stok yazılırken metin olarak tutulur. */
export type SizeRow = { label: string; stock: string };

export function sizeRowsTotal(rows: SizeRow[]): number {
  return rows.reduce((sum, row) => sum + (Number.parseInt(row.stock, 10) || 0), 0);
}

/**
 * Ürünün bedenleri ve her bedenin stoğu. Hazır listeden (harfli, numaralı,
 * ayakkabı, çocuk) toplu eklenir ya da beden elle yazılır.
 */
export function SizeStockEditor({
  rows,
  onChange,
}: {
  rows: SizeRow[];
  onChange: (rows: SizeRow[]) => void;
}) {
  const [custom, setCustom] = useState("");
  const full = rows.length >= MAX_SIZES;

  function addLabels(labels: string[]) {
    const have = new Set(rows.map((row) => row.label));
    const added = labels
      .map(cleanSizeLabel)
      .filter((label) => label && !have.has(label))
      .slice(0, MAX_SIZES - rows.length)
      .map((label) => ({ label, stock: "0" }));
    if (added.length > 0) onChange([...rows, ...added]);
  }

  function addCustom() {
    const label = cleanSizeLabel(custom);
    if (!label) return;
    addLabels([label]);
    setCustom("");
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border p-4" data-testid="size-editor">
      <div className="space-y-1">
        <Label>Bedenler ve stok</Label>
        <p className="text-xs text-muted-foreground">
          Her bedenin stoğunu ayrı girin. Stoğu 0 olan beden müşteriye “tükendi” görünür ve
          seçilemez.
        </p>
      </div>

      <Select
        value=""
        onValueChange={(id) => addLabels(SIZE_PRESETS.find((p) => p.id === id)?.labels ?? [])}
      >
        <SelectTrigger className="rounded-xl" aria-label="Hazır beden listesi ekle" disabled={full}>
          <SelectValue placeholder="Hazır beden listesi ekle" />
        </SelectTrigger>
        <SelectContent>
          {SIZE_PRESETS.map((preset) => (
            <SelectItem key={preset.id} value={preset.id}>
              {preset.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {rows.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {rows.map((row, index) => (
            <li
              key={row.label}
              className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2 rounded-xl bg-muted/50 p-2"
            >
              <span className="min-w-0 truncate pl-1 text-sm font-semibold">{row.label}</span>
              <Input
                type="number"
                min={0}
                inputMode="numeric"
                aria-label={`${row.label} beden stoğu`}
                value={row.stock}
                onChange={(event) =>
                  onChange(
                    rows.map((item, i) =>
                      i === index ? { ...item, stock: event.target.value } : item,
                    ),
                  )
                }
                className="h-9 rounded-lg"
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-9 shrink-0 rounded-full text-muted-foreground"
                aria-label={`${row.label} bedenini kaldır`}
                onClick={() => onChange(rows.filter((_, i) => i !== index))}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          Henüz beden eklenmedi. Beden eklemezseniz ürün tek stokla satılır.
        </p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Input
          placeholder="Başka beden yazın (örn. 4XL)"
          aria-label="Başka beden"
          maxLength={MAX_SIZE_LABEL}
          value={custom}
          disabled={full}
          onChange={(event) => setCustom(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addCustom();
            }
          }}
          className="rounded-xl"
        />
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          disabled={full || !cleanSizeLabel(custom)}
          onClick={addCustom}
        >
          <Plus className="size-4" /> Ekle
        </Button>
      </div>

      {rows.length > 0 ? (
        <p className="text-sm font-medium">Toplam stok: {sizeRowsTotal(rows)}</p>
      ) : null}
    </div>
  );
}
