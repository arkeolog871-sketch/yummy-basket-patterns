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

- Keep customer access boundaries in `HomeAuthGate` and guard product additions before cart mutation, so public browsing cannot bypass shopping sign-in.

- Privileged restaurant image deletion must validate the stored path against the restaurant ID obtained from server authorization; gallery row ownership alone cannot establish file ownership.

- Public catalog read policies must require a published restaurant while preserving owner reads, so unpublished products and gallery rows stay private.
- Review verification must exclude the reviewed restaurant's own vendors without backfilling settled reviews, so self-orders cannot create new verified-purchase badges.
- Diagnostic error records must store masked addresses and coarse browser categories, so raw device fingerprints are not retained.
- Signup, code and reset responses must not reveal account existence (rule in `src/lib/AGENTS.md`).
- Browser-supplied login reports must use an explicitly unverified event namespace and never authoritative success status, so audit history cannot falsely attest authentication.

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

## Uygulama adı: SüperCep (27 Aralık 2026, sahibin kararı)

Görünen ad "SüperCep" (eskisi "Silvan Cebimde"); ekler: SüperCep'e, SüperCep'te,
SüperCep'ten. Bilerek DEĞİŞMEYENLER, yeniden adlandırma: alan adı
`uygulamamcebimde.online`, iletişim e-postası, uygulama kimlikleri
(`online.uygulamamcebimde.app`), tarayıcı kimliğindeki `SilvanCebimde` işareti,
`SilvanNative`/`SilvanPush` köprüleri, basılı QR adresleri ve dosya yolları.
Kurulu uygulamalar ve mağaza güncellemeleri bunlara bağlı. Meta'da onaylı
WhatsApp şablonunun metni de Meta'dakiyle aynı kalmalı (`src/lib/whatsapp.ts`).

- Ulusal dil (27 Aralık 2026, sahibin kararı): genel tanıtım metinlerinde şehir adı
  geçmez. Bölge adları yalnız gerçek veriden gelir (seçili bölge, işletme adresi).
- Tanıtım dili "şehir" (28 Aralık 2026, sahibin kararı): site, uygulama, mağaza ve
  reklam metinlerinde "mahalle" ifadesi KULLANILMAZ. Mesaj: şehrinde ne ararsan
  cebinde. Ana slogan "Şehrin cebinde"; açıklama "Şehrinde ne ararsan cebinde".
  (Adres alanlarındaki "Mahalle, sokak, no" ve arama eş anlamlıları tanıtım değildir.)
- Lovable kredisi harcatan hiçbir işlem (ajana mesaj, yeni proje) sahibin açık
  onayı olmadan yapılmaz.

## Bildirim altyapısı: yalnız WhatsApp (7 Aralık 2026, sahibin kararı)

Telefon bildirimi (web push + FCM/APNs), işletmeye sipariş e-postası ve
uygulama içi Bildirimler sayfası kaldırıldı. Sipariş bilgilendirmesinin tek
kanalı WhatsApp Cloud API (0850 885 43 98): `src/lib/whatsapp*.ts`,
`/api/public/whatsapp/webhook`, kurucu paneli → Siparişler → WhatsApp.

- Push/FCM/e-posta bildirimini geri ekleme; yeni bir bildirim ihtiyacı WhatsApp
  şablonu olarak çözülür (Meta onayı gerekir, Bilgilendirme kategorisi).
- Giriş/doğrulama e-postaları (OTP, şifre sıfırlama) bildirim değildir, durur.
- `fcm_tokens`, `push_subscriptions`, `notifications`, `order_vendor_alerts`
  tabloları veri kaybı olmasın diye silinmedi; kod artık okumuyor/yazmıyor.
- Mobil uygulamaların yerel kodunda (SilvanPushPlugin, FCM) bildirim parçaları
  hâlâ var ama web tarafı onları çağırmıyor. Eski "iOS bildirim kaydı" işi
  (build 36) artık gerekmiyor; bir sonraki yerel sürümde istenirse bu
  parçalar ve bildirim izni metinleri sökülebilir, önce sahibine sor.

## Yetkili bildirimleri (13 Aralık 2026, sahibin kararı)

Yukarıdaki "yalnız WhatsApp" kararının tek istisnası: telefon bildirimi (FCM/APNs)
YALNIZ yetkililere (kurucu + aktif bölge sayfa yöneticisi) ve YALNIZ iki olayda
gider: yeni işletme başvurusu (kurucu + başvurunun ilçesinin yöneticisi) ve yeni
hesap silme talebi (yalnız kurucu). Kod: `src/lib/fcm.server.ts`,
`src/lib/staff-push*.ts`; kurucu paneli → Ayarlar → Bildirimler (bölge
yöneticisinde de aynı yerde).

- Müşteri veya işletmeye bildirim, yayın konusu ("herkese duyuru") ya da izin
  istemi ekleme; yeni bir olay eklemeden önce sahibine sor.
- `sendStaffPush` alıcıları her gönderimde veritabanındaki yetkiye göre yeniden
  süzer; cihaz kaydı (`registerStaffDevice`) panel yetkisi ister. Telefonun
  jetonu cihazda bekler, yalnız yetkili "bildirimleri aç" deyince sunucuya gider.
- Bildirim metni kilit ekranında görünür: e-posta/telefon gibi kişisel veri yazma.
- Gönderim için Lovable gizli anahtarı `FIREBASE_SERVICE_ACCOUNT_JSON` gerekir;
  iOS teslimatı Firebase'deki APNs anahtarına bağlıdır.

## Bölge yöneticisinin paneli (28 Aralık 2026, sahibin kararı)

Kurucunun bölge yetkisi verdiği kişi (`page_manager_roles`) Hesabım'da "Kişisel
hesap" yanında "Yönetici paneli" kartını görür ve `/kurucu` adresinde kurucuyla
aynı düzende çalışır: Bugün, İşletmeler, Siparişler, Ayarlar (Yetkilerim,
Bildirimler). Bütün sayılar ve listeler yalnız kendi bölgesinden gelir
(`src/lib/region-overview.server.ts`, `assertPanelAccess`).

- Kullanıcılar, reklam, site görünümü, güvenlik ve hesap geneli sayılar yöneticiye
  açılmaz; yeni sekme eklerken `ownerOnly` varsayılanını koru.
- `user_roles` içindeki `founder` tam kurucu yetkisidir, "yönetici" değildir;
  arayüzde "Kurucu yap" diye, onay sorularak verilir. `admin` rolünün paneli yok,
  arayüzden artık verilmez. Yönetici yetkisi yalnız Yetkiler sekmesinden verilir.

## Telefon doğrulaması: WhatsApp kodu (8 Aralık 2026, sahibin kararı)

Kurucu paneli → Siparişler → WhatsApp → "Telefon doğrulaması" anahtarı açıkken:
müşteri ilk siparişinde siparişteki telefonu, işletme başvurusunda iletişim
telefonunu, işletmeler panele girerken işletme telefonunu WhatsApp'a gelen 6
haneli kodla bir kez doğrular (`src/lib/phone-verification*.ts`). Kod Meta'da
"Kimlik doğrulama" kategorisindeki `telefon_dogrulama` şablonuyla gider; şablon
onaylı değilse anahtar açılamaz.

- WhatsApp'ı olmayan müşteri sipariş veremez; kurucu numarayı panelden elle
  doğrulayabilir (`verified_phones.user_id = null`). Sabit hat kabul edilmez.
- İşletme yetkisi (`assertVendor`) telefon doğrulamasını içerir; doğrulama
  ekranının kendi işlemleri `allowUnverifiedPhone: true` ile geçer. İşletme
  telefonu değişince doğrulama düşer (`phone_verified_number` eşleşmez).
- Kod düz metin saklanmaz ve gelen kutusuna yazılmaz. SMS ile doğrulama ekleme;
  bildirim/iletişim kanalı yalnız WhatsApp (yukarıdaki karar).

## WhatsApp'tan doğrudan sipariş: bütün işletmeler (8 Aralık 2026, sahibin kararı)

Ödeme sayfasındaki "Siparişi WhatsApp'tan gönder" müşterinin kendi WhatsApp'ını
işletmenin cep numarasına sipariş özetiyle açar; sipariş uygulamada oluşmaz.
İşletmenin cep telefonu yoksa (sabit hat) sipariş telefonla alınır: ödeme
sayfası "İşletmeyi ara" ekranı gösterir, `placeOrder` bu işletmelere uygulamada
sipariş kabul etmez (`canOrderViaWhatsApp`, `PHONE_ORDER_ONLY_MESSAGE`,
`src/lib/order-contact.ts`; sahibin kararı, 9 Aralık 2026). Sebep: 0850 hattı
pasif, uygulamada oluşan sipariş işletmeye haber vermeden panelde kalıyordu.

- Düğmeye basılması, "Ara" ve "WhatsApp'tan yaz" dokunuşları `contact_events`
  tablosuna müşterinin hesabıyla yazılır (`src/lib/contact-events*.ts`); kurucu
  paneli → Siparişler → Yönlendirmeler. Adres, not ve mesaj içeriği yazılmaz,
  kayıtlar işletmelerle paylaşılmaz (gizlilik/KVKK sürüm 6).
- Müşterinin kimliği istemciden alınmaz, oturum anahtarından sunucuda okunur.

## 0850 WhatsApp hattı pasif (8 Aralık 2026, sahibin kararı)

Sipariş müşterinin kendi WhatsApp'ından işletmeye gittiği için platform hesabı
(WhatsApp Cloud API, 0850 885 43 98) pasif: `PLATFORM_WHATSAPP_ACTIVE = false`
(`src/lib/whatsapp.ts`). Hiçbir mesaj gönderilmez (`callGraph`/
`whatsappConfigured`), web kancası olayları kaydetmez, telefon doğrulaması
istenmez; ödeme sayfasındaki 0850 izin kutusu, işletme paneli/kurucu formundaki
bildirim ayarı ve kurucu panelindeki WhatsApp sekmesi gizli. Yukarıdaki iki
WhatsApp bölümü (bildirim, telefon doğrulaması) bu yüzden şu an çalışmıyor.

- Kurucu duyuruları kendi WhatsApp Business hesabından gönderiyor; numaralar
  kurucu paneli → Kullanıcılar → Rehber'den .vcf/.csv olarak alınır
  (`src/lib/contact-directory*.ts`). Ticari ileti izni sütunu korunmalı.
- Kod ve tablolar silinmedi; hattı yeniden açmadan önce sahibine sor.

## Kurumsal iletişim bilgisi (9 Aralık 2026, sahibin kararı)

Uygulamada görünen iletişim: silvancebimde@gmail.com ve 0850 885 43 98
(`site_settings.founder_contact_*`, `platform_identity.email/phone`, yedek değer
`DEFAULT_FOUNDER_CONTACT`). Kurucunun kişisel e-postasını veya cep telefonunu
koda, yasal metinlere ya da görünür alanlara yazma.

- `*.functions.ts` files export only `createServerFn` declarations and types; helpers that reach `*.server.ts` live in a sibling `*.server.ts`, because an exported helper stays in the browser bundle and its server imports stop the client build (preview stuck on the splash).
- Public business listing must read every page (`fetchAllPages`), never a fixed row limit, because search runs in memory over that list and businesses past the limit become unfindable.
- Opening WhatsApp from checkout must not empty the cart; only the customer's own "sent" confirmation does, since the handoff does not prove the message was sent.
- Browser-only data that changes what a page renders (the persisted query cache) is applied only after `whenRouteTreeHydrated` fires, never from a root-layout effect alone, because page components hydrate in a later pass than the root layout and would mismatch the server HTML (React #418).
- Business call/WhatsApp targets come from `contactTargetsFor`; signed-out visitors get no `tel:`/WhatsApp href and the buttons open sign-up, so contact cannot be reached without an account.

- Share provider button branding across registration screens, while keeping existing native OAuth handlers intact; the welcome sheet delegates to existing platform sign-in helpers.
- `/auth` and the application gate offer only Google/Apple for sign-in and sign-up; the e-mail paths render only behind `LEGACY_EMAIL_SIGNIN_VISIBLE`, so pre-existing e-mail accounts and the store-review demo login are controlled by one flag.

- Business application city/district must match an active `service_areas` row and use its canonical spelling; pinned locations are verified server-side against the official district polygon stored in `official_region_boundaries` first and live MİDAS only for areas without a stored polygon (`official-region.server.ts`), failing closed when neither can decide, because the MİDAS service is unreachable from the server and map address suggestions are not authoritative region evidence. Stored polygons come from MİDAS, a founder upload of the official file, or an OpenStreetMap-derived file the owner accepted (10 Dec 2026); each row keeps its real `source` and the UI must never label an `openstreetmap` row as official (ODbL attribution shown). All are checked against the area's known business locations before saving. The table holds every district of the country (provincial centres included), not only service areas, loaded in batches from the nationwide official file.
- Phone code rows belong to the requesting account: verify/failure writes need matching `user_id`, and another account's unexpired code is never overwritten.
- Browser error reports reach `app_errors` only from a caller with a verified session; signed-out reports go to the server log only, so the error list cannot be inflated anonymously.

## Bölgeye göre liste (29 Aralık 2026, sahibin kararı)

Müşteri yalnız kendi bölgesinin işletmelerini görür: bölge konumdan bulunur
(kayıtlı ilçe sınırları, `visitor-region.server.ts`) ya da başlıktan seçilir;
elle seçim "Konumuma göre" denene kadar geçerlidir (`region-store.ts`).

- Merkez ilçeler tek bölge sayılır, taşra ilçeleri yalnız kendini görür. Yeni bir
  büyükşehir açılınca merkez ilçeleri `region-view.ts` → `CENTRAL_DISTRICTS`'e ekle.
- İşletme listeleyen her müşteri sayfası `businessesInRegion` ile süzülür. Tek istisna
  ana sayfadaki Öne çıkanlar (31 Aralık 2026, sahibin kararı): bölgeye göre süzülmez
  ve sıralanmaz, herkes her yerde aynı işletmeleri aynı sırayla görür.
- Koordinat saklanmaz; sunucuya ~100 m'ye yuvarlanarak gider.

## Parça parça yükleme (30 Aralık 2026, sahibin kararı)

Müşteriye ve panele yalnız o an ekranda gereken veri gider.

- Müşteri listeleri sunucuda bölgeye göre süzülür ve sayfalanır
  (`catalog-list.ts`); bütün işletmeleri tarayıcıya gönderen sorgu ekleme.
- Yayındaki işletmeler sunucuda 30 saniye hazır tutulur (`CATALOG_TTL_MS`); bu
  bellekte yalnız herkese açık sütunlar durur, kullanıcıya özel veri konmaz.
- `/kurucu` sekmeleri yalnız kendi sorgusunu çalıştırır (`enabled`), uzun listeler
  `useIncremental` ile çizilir; "Yenile" açık bölümden fazlasını beklemez.
- `tests/unit/catalog-list.test.ts` veri boyutunu sınırlar; sınırı büyütmek yerine
  gönderilen veriyi azalt.
