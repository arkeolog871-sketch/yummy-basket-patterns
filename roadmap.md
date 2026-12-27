# Yol haritası — bölgesel sayfa yöneticiliği

## Modernizasyon paketi (25 Aralık 2026)
- [x] /android, /mobil, /iphone → mağaza bağlantılı /uygulama sayfasına yönleniyor (telefonda denendi).
- [x] Dört güvenlik uyarısı kapatıldı: bildirim cihazı yalnız kendi kaydından silinir; kimse kendi başvurusunu ya da yetkilisi olduğu işletmenin belgesini sonuçlandıramaz; yayından kalkan işletmenin görselleri sunulmaz (404 doğrulandı).
- [x] İşletme listesi: "İşletmeler" dili, "Şu an açık / Sipariş alır / Adrese gelir" süzgeçleri (22 adrese gelen işletme doğrulandı).
- [x] Boş vitrinde çalışma saati ve iletişim düğmeleri, ilk değerlendirme çağrısı, kartlarda "0.0" yerine "Yeni".
- [x] İşletme panelinde profil doluluğu çubuğu ve kapak fotoğrafı hatırlatması (girişli denendi).
- [x] İşletme sayfası açılış uyarısı giderildi; rehber dışa aktarımında marka adı birleştirildi.
- [ ] Ana sayfadaki reklam görselinde eski marka yazımı (engel: yeni görseli sahibinin onaylaması gerekiyor).

## Otomatik işletme kapağı (24 Aralık 2026)
- [x] Listeler, ana sayfa ve işletme sayfasında marka tonunda isimli standart kapak; yüklenen görsel öncelikli.
- [x] Panel önizlemelerine standart görünüm eklendi; telefon/bilgisayarda gerçek işletmelerle standart kapak ve mevcut fotoğraf önceliği doğrulandı. 83 test geçti; panelde yeni fotoğraf yükleme işlemi yapılmadı.

## Sponsorlu alan döngüsü (24 Aralık 2026)
- [x] Sponsorlu işletme ve reklam şeritlerinde son karttan ilk karta dönüşü güvenceye al.
- [x] 15 birim testi geçti; iki sponsorlu kart telefon/bilgisayarda iki kez başa döndü ve yeniden ilerledi. Reklam panosunda tek reklam olduğu için çoklu reklam geçişi tarayıcıda denenemedi.

## Resmî il/ilçe ve konum verisi (10 Aralık 2026)

- [ ] MİDAS doğrulamasının başarılı gerçek veri akışını tamamla (engel: resmî WFS çağrıları HTTP 400 döndürüyor; erişim bağlantısı oluşturma oturum istiyor). OpenStreetMap bölge kanıtından çıkarıldı.
- [x] Resmî servis yanıt vermezse veya nokta resmî sınırda bulunmazsa başvuruyu durdur ve ekranda açık uyarı göster; sunucu kuralı birim testinde doğrulandı.
- [x] Resmî bölge ve mevcut bölge kuralları için 19 birim testi geçti.
- [ ] Telefon görünümünde girişli başvuru kontrolü (engel: deneme hesabı form yerine hesap tamamlama ekranında kaldı).

## Google ve Apple ile kayıt (10 Aralık 2026)

- [x] Kayıt sayfası ve açılış penceresini yalnız Google/Apple seçeneklerine çevir.
- [x] İşletme başvurusunda e-posta ile yeni hesap açmayı kaldır; mevcut hesap girişini koru.
- [x] Telefon görünümünde seçenekleri, kapatmayı ve mevcut hesap girişini doğrula.

## Günlük kullanım değerlendirmesi (10 Aralık 2026)

- [x] Önizlemede açılış örtüsünün kalkmaması
- [x] Giriş ekranında "Giriş yap / Yeni hesap aç" seçimi en üstte
- [x] WhatsApp'a geçince sepet boşalmıyor; "Mesajı gönderdim" ve "Sepetime geri dön"
- [x] İşletme paneli ve sipariş geçmişi metinleri WhatsApp siparişini anlatıyor
- [x] İşletme listesi 100 kayıtta kesilmiyor (canlıda tam 100 etkin işletme vardı)
- [x] Kayıt olmadan işletme ve ürünleri görme; sepet ve sipariş için giriş gerekli
- [ ] Kapsamlı güvenlik taraması sonucu (tarama başlatıldı, sonuç bekleniyor)

## Seçilen güvenlik bulguları (9 Aralık 2026)

- [x] Harita tarayıcı anahtarını yalnız kayıtlı alan adıyla eşleşen isteklere döndür; aksi halde mevcut OpenStreetMap seçeneğini kullan.
- [x] Kurucu giriş raporunun hız sınırı dalının dışarıya bilgi sızdırmadığını doğrula.
- [x] Reklam sayaçlarında IP/reklam bazlı tekilleştirmeyi ve anonim doğrudan çağrı yasağını doğrula.
- [x] İşletme profili kaydında bekleyen başvuruların özel telefonlarını sorgulamayı kaldır.

## Seçilen güvenlik bulguları (8 Aralık 2026)

- [x] Seçilen 27 bulguyu mevcut kod ve veritabanı ile doğrula.
- [x] 15 düzeltmeyi doğrula: bölgesel menü/sipariş erişimi, marka dosyaları, paylaşım adresleri, kaldırılmış push/ses/asistan işlemleri, hata gizliliği, giriş denetimi, hesap varlığı yanıtı, ürün/galeri RLS ve yeni yorum doğrulaması.
- [x] 113 birim testi ve 8 izole PostgreSQL erişim/yorum kontrolünü çalıştır; kapalı marka dosyası için önizlemede 404 doğrula.
- [x] 15 bulguyu düzeltildi, amaçlanan 9 işlemi gerekçeleriyle göz ardı edildi olarak güncelle; başka bulguya dokunma.
- [ ] Harita anahtarının Google tarafındaki alan adı/API kısıtlarını doğrula (engel: harici Google Cloud ayarlarına erişim yok; uygulamadaki referrer alanı boş).
- [x] Reklam sayaçlarına IP/reklam bazlı tekrar engeli ekle; anonim doğrudan sayaç çağrısını kapat.
- [ ] İşletme telefon değişimini kurucu onayıyla uygula (engel: yeni onay akışı için kullanıcı kararı).
- [x] Önizlemeyi durduran product-import.functions istemci içe aktarma hatası giderildi (yardımcılar product-import.server.ts'e taşındı); giriş ekranı önizlemede açılıyor.

- [x] page_manager_roles tablosu + RLS + yardımcı fonksiyonlar (migration)
- [x] founderExists kaynaklı menü görünürlüğü hatası
- [x] getMyAccessContext/useAccess: isPageManager + regions
- [x] Header ve /kurucu erişim mantığı (isFounder || isPageManager)
- [x] Bölge yöneticisi için sınırlı panel sekmeleri
- [x] Sunucu taraflı bölge kontrolleri (işletme/ürün/sipariş/başvuru)
- [x] Sahip hesabı koruması (setUserRole, deleteUser)
- [x] PageManagerPanel (yetki ver/geri al)
- [x] typecheck + build
- [x] iPhone Google girişi: intent:// aktarımı yalnızca Android'de, doğru "bu tarayıcıda başladı" kontrolü + testler
- [ ] Apple/e-posta girişi sonrası doğrudan işletme başvuru formuna dönüş
- [x] Google Cloud harita anahtarı bağlama + Maps JavaScript API/yönlendirici doğrulaması (tüm alan adlarında OK)
- [ ] Başvuru formunda enlem/boylam yerine haritadan konum işaretleme

- [ ] Soru: ChatGPT desteği — Lovable AI zaten OpenAI modellerini kullanıyor; kendi OpenAI anahtarı istenirse ayrı bağlantı açılacak (kullanıcı onayı bekliyor).

## Yapay zekâ özellikleri (plan onaylandı)

- [x] Aşama 1 — Fotoğraftan ürün çıkarma (satıcı paneli): sunucu fonksiyonları, isimle eşleşen aktarım RPC'si, onay listesi arayüzü, testler; uçtan uca doğrulandı
- [x] Aşama 2 — Akıllı arama: ana sayfa araması serbest cümleleri anlar; AI yanıt vermezse normal aramaya döner
- [x] Aşama 3 — Sipariş asistanı sohbeti: arama/menü/sepet araçları; sipariş yalnızca kullanıcı onayıyla
- [x] Aşama 4 — Ürün açıklaması ve görseli üretme (satıcı ürün formunda "Açıklama üret" / "Görsel üret")
- [x] Güvenlik: eşleştirme kodu sütunlarında açık REVOKE (vitrin yetkileri korundu)

## Yapay zekâ asistanı (genel amaçlı)

- [x] Sesli sohbet: mikrofon kaydı → metin (google/gemini-3.5-transcribe), yanıt → ses (openai/gpt-4o-mini-tts)
- [x] Kullanıcı talimatı (kalıcı, cihazda saklanır, sistem kuralını geçersiz kılamaz)
- [x] İnternet araştırması (searchWeb + readWebPage; rehber/pazaryeri siteleri filtreli)
- [x] İşletme bilgisi YALNIZCA veritabanından (prompt + mekanik filtre)

## Hukuki uyum mimarisi (plan onaylandı, 24 Eylül 2026)

- [x] Uyum tabloları + RLS + değiştirilemez kayıtlar (legal_acceptances, audit_logs, complaint_events, communication_consents)
- [x] Sürümlü 14 belge, Yasal Merkez (/yasal), yazdırma, tüketiciyi zayıflatan ifadeler düzeltildi
- [x] Onay ayrımı: Kullanım Koşulları kabulü ≠ KVKK aydınlatma; sürüm değişince yeniden kabul
- [x] Pazarlama izni/ret geçmişi (Hesabım), şikâyet oluşturma
- [x] Ödeme: satıcı kimliği kutusu, ön bilgilendirme onayı, siparişe kalıcı kopya
- [x] İşletme: sözleşme sürüm onayı, doğrulama durumu, bedel dökümü; belge/doğrulama olmadan yayın engeli (veritabanı)
- [x] Kurucu: Platform Kimliği + Hukuk ve Uyum Merkezi listeleri
- [x] İşletme belge yükleme ekranı ve kurucu belge onay/red düğmeleri
- [x] Kurucu için şikâyet/iade/rapor karar ekranları, ihlal kaydı formu, ikinci onay akışı
- [x] Yorumda "doğrulanmış sipariş" etiketi ve "Bildir" düğmesi, satıcı cevabı
- [x] Hesap silmede anonimleştirme işlemi
- [x] Sağlayıcıdan bağımsız, imzalı ödeme bildirimi ucu (kuruluş seçilince bağlanacak; PAYMENT_WEBHOOK_SECRET bekliyor)
- [ ] Tarayıcı üzerinden uçtan uca senaryolar (A–S)

- [ ] 16 hukuki belge yayından önce hukukçu onayı (engel: hukukçu incelemesi)
- [x] Yasal Merkez: sürüm, yürürlük, hedef kitle görünür

## Giriş sayfası: yalnız Google ve Apple (10 Aralık 2026)
- [x] /auth üstte giriş, altta kayıt; en altta işletme başvuru düğmesi
- [x] İşletme başvurusu girişi yalnız Google/Apple, form otomatik dolar
- [x] E-postayla açılmış mevcut hesaplar için küçük giriş bağlantısı açık (sahibin son kararı)

## Resmî sınırın kayıtlı kopyası (10 Aralık 2026)
- [x] Resmî ilçe sınırı veritabanında saklanır; konum önce bununla doğrulanır, MİDAS'a bağlı kalmaz
- [x] Yönetici paneli → Bölgeler: sınır dosyası yükleme, MİDAS'tan alma, kayıt durumu
- [x] Bütün Türkiye ilçe sınırı dosyasının tek seferde yüklenmesi (il merkezleri ve diğer ilçeler)
- [ ] Ülke ilçe sınırı dosyası yüklenecek (engel: MİDAS sunucudan yanıt vermiyor; resmî dosyayı sahibi indirecek)

## 2026 yıl özeti (26 Aralık 2026)
- [x] Hikâye (1080×1920) ve kaydırmalı gönderi (1080×1350) görselleri

## 2026 Reels müzik değişikliği (26 Aralık 2026)
- [x] Kürt ezgili, mistik ve oyun havası olmayan v6 müzik sahibi tarafından onaylandı.
- [x] Onaylı v6 müzik sekiz görsellik Reels’e uygulandı; 28 sn, 1080×1920, aynı görüntü akışı ve AAC ses doğrulandı.
- [ ] Instagram’da yayın (engel: yeni videonun yayın onayı).

## Müşteri alt gezinmesi (26 Aralık 2026)
- [x] Ana sayfa, Kategoriler, Sepet ve Hesabım alt düğmeleri; mevcut giriş sınırları korunur.
- [x] Mobil gezinme, kategori seçimi, oturumsuz sepet/hesap yönlendirmesi, kaydırma ve masaüstü görünümü doğrulandı; 27 test geçti.

## Sepet geçmişi (26 Aralık 2026)
- [x] Sepette kişiye özel arama, WhatsApp yönlendirmesi ve uygulama sipariş tablosu; gerçek hesapla telefon görünümü, sekme yenilemesi ve girişsiz erişim doğrulandı. 21 ilgili test geçti.

## Turkuaz renk paleti (26 Aralık 2026)
- [x] Düzeni koruyarak turkuaz palet uygulandı, önceki palet kurucu Görünüm bölümünde hazır şablon olarak korundu.
- [x] 53 palet/gezinme/geçmiş testi ve derleme geçti; telefonda ana sayfa, kategoriler ve sepet geçmişi doğrulandı.
- [ ] Kurucu panelinde şablon seçimi ve kaydını gerçek oturumla doğrulama (engel: önizleme oturumu ikinci doğrulama adımını geçmedi).

## Proje izleme: müşteri gezinmesi (27 Aralık 2026)
- [x] Bilgisayar ve tablette Ana sayfa, Kategoriler, Sepet ve oturuma göre Hesabım/Giriş yap bağlantıları; üstteki yalnız-paylaşma düzeni korunur.
- [x] Hesabım → Hesap bölümünde müşteri çıkışı; geçici müşteri hesabıyla giriş ekranına dönüş doğrulandı.
