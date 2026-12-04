<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

## Paralel düzenleme tehlikesi (yaşanmış olay)

Bu depo iki taraftan birden değişiklik alıyor: Lovable editörü ve GitHub
pull request'leri. Lovable'ın ağacı `main`'in gerisindeyse, yaptığı
birleşme PR'dan gelen dosyaları sessizce düşürebiliyor.

19 Eylül 2026'da bu oldu (`9bbdcf6`): bir birleşme `src/lib/product-import.ts`,
`src/lib/vendor-pairing.functions.ts` ve üç göç dosyasını sildi ama onları
çağıran bileşenleri bıraktı. `main` derlenmez hale geldi
(`Cannot find module '@/lib/product-import'`). Canlı site eski dağıtımdan
geldiği için sorun fark edilmedi.

Kaçınmak için:

- Bir konu aynı anda ya Claude Code'da ya Lovable'da olsun, ikisinde birden
  değil. PR açıkken o alana Lovable'dan dokunma.
- Bir bileşen `@/lib/...` altından bir modül çağırıyor ve o dosya ağaçta
  yoksa, çözüm modülü yeniden yazmak veya bileşeni silmek değil, `main`'i
  çekmektir.
- Birleşme çakışmasında GitHub tarafında var olup sende olmayan dosyayı
  koru.
- `supabase/migrations/**` dosyalarını silme: göç üretimde uygulanmış
  olabilir, dosyayı silmek veritabanını geri almaz ama yeni ortamların
  şemasını bozar.

Aynı kurallar Lovable'ın proje bilgisine (project knowledge) de yazıldı.

- Keep homepage column preference browser-local and hydrate it after mount; use the card's compact variant only on the homepage so other business lists retain their layout.

## Bekleyen iOS işi: bildirim kaydı çalışmıyor (bir sonraki iOS sürümünde ilk iş)

Bir sonraki iOS sürümü (build 36 ve sonrası) hazırlanırken önce sahibine bunu
hatırlat ve sürüme ekle. 4 Aralık 2026'da tespit edildi, sahibi "ileride ilk
iOS sürümünde" dedi.

- Belirti: iPhone'da hiçbir cihaz bildirim için kaydolamıyor. 7 günde 156
  iPhone kullanıcısı, 0 yeni FCM jetonu; sistem hatası
  "[ios-push] izin verildi ama bildirim anahtarı 3 dakikada da gelmedi".
- Doğrulanmış ve DOĞRU olanlar (değiştirme): Apple App ID'de Push
  Notifications açık; APNs anahtarı 9Y69NFYVVH (Team YP8PRJ4Q6M, Sandbox &
  Production) Firebase'e Production olarak yüklü; GoogleService-Info.plist
  derlemeye kopyalanıyor; SilvanPushPlugin kayıtlı; aps-environment=production.
- Yapılacak: (1) SilvanPushPlugin'e teşhis metodu: bildirim izni durumu,
  isRegisteredForRemoteNotifications, Messaging.apnsToken var mı,
  didFailToRegisterForRemoteNotificationsWithError mesajı, son FCM hatası;
  web tarafı bunu "[ios-push]" hata kaydına eklesin. (2) getFcmToken'da APNs
  jetonu yoksa ve izin verilmişse registerForRemoteNotifications'ı yeniden
  çağır.
