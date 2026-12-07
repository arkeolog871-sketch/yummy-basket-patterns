// SİLVAN CEBİMDE — eski push bildirim service worker'ı.
// Telefon bildirimi kaldırıldı (sipariş bilgilendirmesi artık WhatsApp'tan).
// Daha önce kaydolmuş tarayıcılarda bu dosya güncellenince kendini kaldırır.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(self.registration.unregister());
});
