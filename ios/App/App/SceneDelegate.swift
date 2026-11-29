import UIKit
import Capacitor
import GoogleSignIn

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // Uygulama kapalıyken paylaşılan bir işletme bağlantısıyla açıldıysa
        // (Universal Link) bağlantı burada gelir. Köprü önce ana sayfayı
        // yüklemeye başlıyor; bir sonraki turda işletme sayfası yüklenir ve
        // o yüklemenin yerini alır.
        if let url = connectionOptions.userActivities.compactMap({ Self.sharedPageURL(from: $0) }).first {
            DispatchQueue.main.async { [weak self] in self?.openInWebView(url) }
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        // GoogleSignIn oturumu kendi URL şemasıyla döner; önce ona sor, o
        // sahiplenmezse Capacitor'a devret.
        for context in URLContexts where GIDSignIn.sharedInstance.handle(context.url) {
            return
        }
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        // Uygulama arka plandayken gelen paylaşılan işletme bağlantısı.
        if let url = Self.sharedPageURL(from: userActivity) {
            openInWebView(url)
            return
        }
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    /// Paylaşılan işletme sayfası bağlantısı (Universal Link) mı?
    ///
    /// Sitedeki apple-app-site-association yalnızca "/restoran/" altındaki
    /// yolları uygulamaya veriyor; burada da aynı sınır uygulanır. Uygulama
    /// sitenin kendisini (server.url) yüklediği için bağlantı aynı web
    /// görünümünde açılır: kullanıcı doğrudan paylaşılan işletmenin sayfasına
    /// gelir. (Swift blok yorumları iç içe geçer; yol örneğini blok yorumda
    /// yıldızla yazmak derlemeyi bozuyordu.)
    static func sharedPageURL(from activity: NSUserActivity) -> URL? {
        guard activity.activityType == NSUserActivityTypeBrowsingWeb,
              let url = activity.webpageURL,
              url.scheme == "https",
              url.host == "uygulamamcebimde.online",
              url.path.hasPrefix("/restoran/") else {
            return nil
        }
        return url
    }

    private func openInWebView(_ url: URL) {
        guard let bridge = window?.rootViewController as? CAPBridgeViewController else { return }
        bridge.loadViewIfNeeded()
        guard let webView = bridge.webView else { return }
        webView.load(URLRequest(url: url))
    }
}
