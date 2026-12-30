import { useEffect, useState } from "react";
// Küçük kopya (195 KB yerine); derlemede adı özetlenir, telefonda kalıcı saklanır.
import splashLogo from "@/assets/logo-mark.webp";

/**
 * Splash en fazla bu kadar bekler. Ayarlar isteği hiç sonuçlanmazsa (kopuk
 * ya da çok yavaş bağlantı, DNS takılması) örtü kalkmıyordu; tam ekran ve
 * z-999 olduğu için de uygulama hiçbir dokunuşa cevap vermiyor, kullanıcıya
 * donmuş gibi görünüyordu. Renk şemasının bir an geç gelmesi, uygulamanın
 * hiç açılmamasından iyidir.
 */
const SPLASH_MAX_MS = 4_000;

/**
 * Site ayarları (renk şeması) yüklenene kadar geçen 1-2 saniyede eski/varsayılan
 * renklerin bir an görünmesini (FOUC) tam ekran logo ile örter; ayarlar hazır
 * olduğunda yumuşak geçişle kaybolur. Koyu turkuaz zemin açılışı belirginleştirir;
 * amblemin kendi görseli ve açılış zamanlaması korunur.
 */
export function SplashScreen({ ready }: { ready: boolean }) {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready && !timedOut) return;
    setFading(true);
  }, [ready, timedOut]);

  // Kaldırma ayrı etkide: tek etkideyken `fading` değişince zamanlayıcı
  // temizleniyor, örtü görünmez hâlde sayfada sonsuza kadar kalıyordu.
  useEffect(() => {
    if (!fading) return;
    const timer = setTimeout(() => setVisible(false), 320);
    return () => clearTimeout(timer);
  }, [fading]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="splash-screen"
      className={`fixed inset-0 z-[999] flex items-center justify-center overflow-hidden bg-splash-background transition-opacity duration-300 ease-out ${fading ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      {/* width/height öznitelikleri + overflow-hidden kap: görselin doğal
          genişliği (512px) hiçbir koşulda ekranı taşırmasın. Kap fixed ve
          viewport boyutunda olduğundan taşan piksel kırpılır, yatay kaydırma
          oluşmaz — overflow-x: clip desteğine bağlı kalmadan garanti. */}
      <img
        src={splashLogo}
        alt=""
        width={256}
        height={256}
        className="h-64 w-64 max-h-[70vw] max-w-[70vw] rounded-[28%] object-contain sm:h-72 sm:w-72"
      />
    </div>
  );
}
