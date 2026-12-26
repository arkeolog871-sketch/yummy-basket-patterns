import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Store } from "lucide-react";
import { useAppCategories } from "@/hooks/useTaxonomy";
import { CATEGORY_ICONS, FALLBACK_CATEGORY_ICON } from "@/lib/category-icons";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/kategoriler")({
  head: () => ({
    meta: [
      { title: "Kategoriler — SİLVAN CEBİMDE" },
      { name: "description", content: "Yerel işletmeleri kategorilerine göre keşfedin: yemek, market, giyim, usta, taksi ve daha fazlası." },
      { property: "og:title", content: "Kategoriler — SİLVAN CEBİMDE" },
      { property: "og:description", content: "İhtiyacınız olan işletmeyi kategori seçerek bulun." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CategoriesPage,
});

function CategoriesPage() {
  const { categories } = useAppCategories();
  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold">Kategoriler</h1>
      <p className="mt-2 text-sm text-muted-foreground">Ne arıyorsunuz? Bir kategori seçin.</p>
      <nav aria-label="İşletme kategorileri" className="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
        {categories.map((category) => {
          const Icon = CATEGORY_ICONS[category.icon] ?? FALLBACK_CATEGORY_ICON;
          return (
            <Link key={category.slug} to="/" search={{ kategori: category.slug }}
              className="flex min-h-18 items-center gap-4 border-b border-border px-4 py-4 last:border-b-0 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring">
              <Icon className="size-6 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 text-base font-semibold">{category.label}</span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          );
        })}
      </nav>
      <Button asChild className="mt-6 min-h-12 w-full rounded-xl">
        <Link to="/restoranlar" search={{}}><Store className="size-5" aria-hidden="true" />Tüm işletmeleri gör</Link>
      </Button>
    </section>
  );
}