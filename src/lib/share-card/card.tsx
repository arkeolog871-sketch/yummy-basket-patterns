/**
 * Paylaşım kartı: işletme sayfasının bağlantı önizlemesinde (WhatsApp,
 * Telegram, Facebook, X…) görünen görsel.
 *
 * Kullanıcı isteği: önizlemede yalnızca kapak fotoğrafı değil, sayfanın
 * kendisi görünsün — kapak, logo ve ad, puan/saat bilgisi, telefon ve
 * menüden ürünler; kart dikey olup ekranın büyük kısmını kaplasın.
 *
 * Bu dosya yalnızca görünümü tarif eder (satori'nin anladığı JSX alt kümesi:
 * birden çok çocuğu olan her kutu `display: flex`). Veri ve görseller
 * çağıran tarafta hazırlanır, böylece Node'da da birebir aynısı çizilebilir.
 */

import { SHARE_CARD_SIZE } from "@/lib/share";

export const SHARE_CARD_WIDTH = SHARE_CARD_SIZE.width;
export const SHARE_CARD_HEIGHT = SHARE_CARD_SIZE.height;

// Sitenin açık tema renkleri (src/styles.css, oklch → sRGB).
const C = {
  background: "#f4edda",
  foreground: "#2c191a",
  card: "#ffffff",
  primary: "#932030",
  muted: "#f0e7d6",
  mutedForeground: "#705252",
  border: "#dcd0b8",
  warm: "#e3b345",
  warmForeground: "#3f191b",
};

export type ShareCardItem = {
  name: string;
  priceLabel: string;
  /** data: URI ya da null (görsel yoksa/indirilemediyse baş harf gösterilir). */
  image: string | null;
};

export type ShareCardData = {
  name: string;
  category: string | null;
  tagline: string | null;
  phone: string | null;
  location: string | null;
  rating: number;
  reviewCount: number;
  hours: string | null;
  delivery: string | null;
  onsiteOnly: boolean;
  cover: string | null;
  logo: string | null;
  appLogo: string | null;
  items: ShareCardItem[];
  itemCount: number;
  host: string;
};

/** Lucide yolları (ISC lisansı), 24×24 çizgi simgeler. */
function Icon({
  paths,
  size,
  color,
  fill = "none",
}: {
  paths: string[];
  size: number;
  color: string;
  fill?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const ICONS = {
  star: [
    "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",
  ],
  clock: ["M12 6v6l4 2", "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z"],
  truck: [
    "M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2",
    "M15 18H9",
    "M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14",
    "M17 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M7 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  ],
  phone: [
    "M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384",
  ],
  pin: [
    "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0",
    "M12 10m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
  ],
  arrow: ["M5 12h14", "m12 5 7 7-7 7"],
};

function initial(name: string): string {
  return name.trim().slice(0, 1).toLocaleUpperCase("tr-TR") || "•";
}

function InfoChip({ icon, label, iconFill }: { icon: string[]; label: string; iconFill?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <Icon
        paths={icon}
        size={30}
        color={iconFill ?? C.mutedForeground}
        {...(iconFill ? { fill: iconFill } : {})}
      />
      <span style={{ fontSize: 28, color: C.mutedForeground, fontWeight: 600 }}>{label}</span>
    </div>
  );
}

function ItemRow({ item }: { item: ShareCardItem }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 24,
        padding: 16,
        borderRadius: 32,
        background: C.card,
        border: `2px solid ${C.border}`,
      }}
    >
      {item.image ? (
        <img
          src={item.image}
          width={100}
          height={100}
          style={{ width: 100, height: 100, borderRadius: 24, objectFit: "cover" }}
        />
      ) : (
        <div
          style={{
            display: "flex",
            width: 100,
            height: 100,
            borderRadius: 24,
            background: C.muted,
            alignItems: "center",
            justifyContent: "center",
            fontSize: 48,
            fontWeight: 800,
            color: C.mutedForeground,
          }}
        >
          {initial(item.name)}
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 6 }}>
        <span
          style={{
            fontSize: 32,
            fontWeight: 700,
            color: C.foreground,
            lineHeight: 1.2,
            lineClamp: 2,
          }}
        >
          {item.name}
        </span>
        <span style={{ fontSize: 32, fontWeight: 800, color: C.primary }}>{item.priceLabel}</span>
      </div>
    </div>
  );
}

export function ShareCard({ data }: { data: ShareCardData }) {
  // Kartın yüksekliği sabit (1080×1350); iki ürün satırı sığıyor. Ürün
  // azsa kapak büyür, kart boş kalmaz.
  const visibleItems = data.items.slice(0, 2);
  const coverHeight = visibleItems.length === 2 ? 400 : visibleItems.length === 1 ? 540 : 680;
  const remaining = Math.max(0, data.itemCount - visibleItems.length);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: SHARE_CARD_WIDTH,
        height: SHARE_CARD_HEIGHT,
        background: C.background,
        fontFamily: "Jakarta, JakartaExt",
        color: C.foreground,
      }}
    >
      {/* Kapak */}
      <div style={{ display: "flex", width: "100%", height: coverHeight, position: "relative" }}>
        {data.cover ? (
          <img
            src={data.cover}
            width={SHARE_CARD_WIDTH}
            height={coverHeight}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              width: "100%",
              height: "100%",
              background: C.warm,
              alignItems: "center",
              justifyContent: "center",
              fontSize: 220,
              fontWeight: 800,
              color: C.warmForeground,
            }}
          >
            {initial(data.name)}
          </div>
        )}
      </div>

      {/* Başlık */}
      <div style={{ display: "flex", flexDirection: "column", padding: "30px 56px 0" }}>
        <div style={{ display: "flex", gap: 14 }}>
          {data.category ? (
            <span
              style={{
                display: "flex",
                padding: "8px 22px",
                borderRadius: 999,
                background: C.muted,
                border: `2px solid ${C.border}`,
                fontSize: 24,
                fontWeight: 700,
                color: C.mutedForeground,
              }}
            >
              {data.category}
            </span>
          ) : null}
          {data.location ? (
            <span
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 22px",
                borderRadius: 999,
                background: C.muted,
                border: `2px solid ${C.border}`,
                fontSize: 24,
                fontWeight: 700,
                color: C.mutedForeground,
              }}
            >
              <Icon paths={ICONS.pin} size={24} color={C.mutedForeground} />
              {data.location}
            </span>
          ) : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 28, marginTop: 22 }}>
          {data.logo ? (
            <img
              src={data.logo}
              width={128}
              height={128}
              style={{
                width: 128,
                height: 128,
                borderRadius: 999,
                objectFit: "cover",
                border: `4px solid ${C.card}`,
                boxShadow: "0 6px 18px rgba(44,25,26,0.18)",
              }}
            />
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <span
              style={{
                fontSize: data.name.length > 22 ? 52 : 62,
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: -1,
                lineClamp: 2,
              }}
            >
              {data.name}
            </span>
            {data.tagline ? (
              <span
                style={{
                  marginTop: 10,
                  fontSize: 30,
                  lineHeight: 1.3,
                  color: C.mutedForeground,
                  lineClamp: 2,
                }}
              >
                {data.tagline}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Bilgi kartı + telefon */}
      <div style={{ display: "flex", flexDirection: "column", padding: "26px 56px 0", gap: 18 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 30,
            padding: "18px 30px",
            borderRadius: 36,
            background: C.card,
            border: `2px solid ${C.border}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Icon paths={ICONS.star} size={30} color={C.primary} fill={C.primary} />
            <span style={{ fontSize: 28, fontWeight: 800 }}>
              {data.reviewCount > 0 ? data.rating.toFixed(1).replace(".", ",") : "Yeni işletme"}
            </span>
            {data.reviewCount > 0 ? (
              <span style={{ fontSize: 26, color: C.mutedForeground }}>
                ({data.reviewCount} değerlendirme)
              </span>
            ) : null}
          </div>
          {data.hours ? <InfoChip icon={ICONS.clock} label={data.hours} /> : null}
          {data.onsiteOnly ? (
            <span
              style={{
                display: "flex",
                padding: "6px 18px",
                borderRadius: 999,
                background: C.muted,
                fontSize: 24,
                fontWeight: 700,
                color: C.mutedForeground,
              }}
            >
              Yerinde hizmet
            </span>
          ) : data.delivery ? (
            <InfoChip icon={ICONS.truck} label={data.delivery} />
          ) : null}
        </div>

        {data.phone ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 16,
              height: 86,
              borderRadius: 999,
              background: C.primary,
              color: "#ffffff",
            }}
          >
            <Icon paths={ICONS.phone} size={36} color="#ffffff" />
            <span style={{ fontSize: 36, fontWeight: 800, letterSpacing: 0.5 }}>{data.phone}</span>
          </div>
        ) : null}
      </div>

      {/* Menü */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          padding: "24px 56px 0",
          overflow: "hidden",
        }}
      >
        {visibleItems.length > 0 ? (
          // Fragment değil: satori 0.26 fragment çocuklarını sütun yerine
          // satıra diziyordu.
          <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
            <div
              style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}
            >
              <span style={{ fontSize: 40, fontWeight: 800 }}>Menü</span>
              <span style={{ fontSize: 26, fontWeight: 600, color: C.mutedForeground }}>
                {data.itemCount} ürün
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 14 }}>
              {visibleItems.map((item, index) => (
                <ItemRow key={`${index}-${item.name}`} item={item} />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Künye */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: 124,
          padding: "0 56px",
          background: C.foreground,
          color: "#ffffff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {data.appLogo ? (
            <img
              src={data.appLogo}
              width={76}
              height={76}
              style={{ width: 76, height: 76, borderRadius: 20 }}
            />
          ) : null}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 32, fontWeight: 800 }}>SİLVAN CEBİMDE</span>
            <span style={{ fontSize: 24, color: "#e8dcc4" }}>{data.host}</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "18px 30px",
            borderRadius: 999,
            background: C.warm,
            color: C.warmForeground,
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          {remaining > 0 ? `+${remaining} ürün daha` : "Sayfayı aç"}
          <Icon paths={ICONS.arrow} size={30} color={C.warmForeground} />
        </div>
      </div>
    </div>
  );
}
