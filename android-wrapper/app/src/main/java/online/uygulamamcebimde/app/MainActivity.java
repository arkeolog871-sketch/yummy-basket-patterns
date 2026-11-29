package online.uygulamamcebimde.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import java.io.File;
import java.util.ArrayList;

public class MainActivity extends Activity {
    private static final String APP_URL = "https://uygulamamcebimde.online/";
    private static final String APP_HOST = "uygulamamcebimde.online";
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int CAMERA_PERMISSION_REQUEST = 1003;
    private static final int LOCATION_PERMISSION_REQUEST = 1004;
    private static final int WEB_CAMERA_PERMISSION_REQUEST = 1005;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 1006;
    private static final int WEB_MIC_PERMISSION_REQUEST = 1007;
    /**
     * Herkese açık duyuruların yayınlandığı konu. Sunucudaki
     * FCM_BROADCAST_TOPIC ve iOS tarafındaki adla birebir aynı olmak zorunda;
     * biri kayarsa yayın o platforma hiç ulaşmaz ve hiçbir hata görünmez.
     */
    private static final String BROADCAST_TOPIC = "tum-cihazlar";
    private static final String PREFS_NAME = "silvan_app";
    private static final String KEY_BATTERY_PROMPT_AT = "battery_prompt_at";
    /** Pil uyarısı reddedilirse bu süre dolmadan bir daha çıkmaz. */
    private static final long BATTERY_PROMPT_INTERVAL_MS = 14L * 24 * 60 * 60 * 1000;
    /** Bildirim izni diyaloğuyla üst üste binmesin diye beklenen süre. */
    private static final long BATTERY_PROMPT_DELAY_MS = 2_500L;
    private static final String ORDER_CHANNEL_ID = "orders";
    private static final int LOAD_TIMEOUT_MS = 25000;
    /**
     * "Web application" istemcisinin Client ID'si (google-oauth.ts'teki
     * tarayıcı akışıyla aynı) — ID token'ın Supabase'in doğrulayabileceği
     * audience ile üretilmesi için requestIdToken() burayı ister. Android'de
     * kayıtlı ayrı "Android" istemcisi (paket adı + imza sertifikası) sadece
     * bu uygulamanın bu Web istemcisi adına native girişe izinli olduğunu
     * doğrular; kodda hiç kullanılmaz. Client ID gizli değil (web paketinde
     * de görünür durumda), sabit kodlanması güvenlik riski oluşturmaz.
     */
    private static final String GOOGLE_WEB_CLIENT_ID =
            "690305033747-s0q65dae6feqfpndvrcmlmoictvehp99.apps.googleusercontent.com";
    /**
     * Native Google akışının her adımı bu etiketle logcat'e de yazılır:
     * {@code adb logcat -s SILVAN_AUTH}. Cihazda kablo yoksa aynı kayıt
     * ekranda kopyalanabilir bir pencerede gösterilir.
     */
    private static final String AUTH_TAG = "SILVAN_AUTH";
    /**
     * Credential Manager ne sonuç ne hata döndürmezse akış sonsuza kadar
     * sessiz kalıyordu — "hesabı seçiyorum, hiçbir şey olmuyor" tam olarak bu.
     * Bu süre dolduğunda tanı penceresi kendiliğinden açılır.
     */
    private static final int AUTH_WATCHDOG_MS = 45_000;

    private WebView webView;
    private View loadingOverlay;
    private View errorOverlay;
    private ValueCallback<Uri[]> fileChooserCallback;
    private WebChromeClient.FileChooserParams pendingChooserParams;
    private Uri imageCaptureUri;
    private Uri videoCaptureUri;
    private String geolocationOrigin;
    private GeolocationPermissions.Callback geolocationCallback;
    private PermissionRequest webPermissionRequest;
    private boolean askedNotificationPermission;
    /** Pil uyarısı oturum başına en fazla bir kez değerlendirilir. */
    private boolean batteryPromptChecked;
    private boolean pageReady;
    private CredentialManager credentialManager;
    private long authTraceStartedAt;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable loadTimeout = this::showLoadError;
    private final Runnable authWatchdog = this::onAuthWatchdogFired;

    @Override
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        setContentView(R.layout.activity_main);
        webView = findViewById(R.id.webView);
        loadingOverlay = findViewById(R.id.loadingOverlay);
        errorOverlay = findViewById(R.id.errorOverlay);
        findViewById(R.id.retryButton).setOnClickListener(v -> retryProductionLoad());
        webView.setBackgroundColor(Color.parseColor("#F4EDDA"));
        applySafeAreaInsets();
        createOrderNotificationChannel();
        subscribeToBroadcastTopic();

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        // First-party session is the app origin. Third-party cookies stay on so
        // Google OAuth / SameSite cookies from Custom Tabs can complete /auth.
        cookies.setAcceptThirdPartyCookies(webView, true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(false);
        // Galeri/kamera `content://` URI döndürür; WebView'ın medyayı okuması için content erişimi açık.
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        // Asistanın sesli yanıtı sunucudan geldikten SONRA çalıyor; o an
        // WebView'in gözünde kullanıcı dokunuşu bitmiş sayılıyor. Bu ayar açık
        // kalırsa ses sessizce hiç çalmıyor (sesli sohbet Android'de duyulmaz).
        // Otomatik oynatan bir reklam/video yok: ses yalnızca kendi kodumuzdan
        // başlatılıyor, bu yüzden kapatmanın yan etkisi yok.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        String ua = settings.getUserAgentString();
        if (ua == null) ua = "";
        if (!ua.contains("SilvanCebimde")) {
            ua = ua + " SilvanCebimde";
        }
        settings.setUserAgentString(ua);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        WebView.setWebContentsDebuggingEnabled(false);
        webView.addJavascriptInterface(new SilvanNativeBridge(), "SilvanNative");
        webView.setWebViewClient(new SilvanWebViewClient());
        webView.setWebChromeClient(new SilvanWebChromeClient());

        if (savedInstanceState == null) {
            if (!loadIncomingOAuthIntent(getIntent())) {
                loadProductionApp();
            }
        } else {
            webView.restoreState(savedInstanceState);
            hideLoadingOverlay();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        loadIncomingOAuthIntent(intent);
    }

    private final class SilvanWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return openExternalOrApp(url);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return openExternalOrApp(request.getUrl().toString());
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (url != null && url.toLowerCase(java.util.Locale.ROOT).startsWith("intent:")) {
                if (keepOAuthIntentInWebView(url)) return;
            }
            if (url != null && isGoogleAuthorizeUrl(Uri.parse(url))) {
                view.stopLoading();
                openOAuthInCustomTab(url);
                view.post(() -> {
                    if (view.canGoBack()) view.goBack();
                });
                return;
            }
            if (shouldLeaveWebView(url)) {
                leaveWebView(view, url);
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            CookieManager.getInstance().flush();
            if (url != null && isTrustedWebOrigin(Uri.parse(url))) {
                pageReady = true;
                hideLoadingOverlay();
                hideErrorOverlay();
                requestNotificationPermissionIfNeeded();
                syncFcmToken();
                mainHandler.postDelayed(
                        MainActivity.this::maybeOfferBatteryExemption,
                        BATTERY_PROMPT_DELAY_MS
                );
            }
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            handler.cancel();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request == null || error == null || !request.isForMainFrame()) return;
            String failing = request.getUrl() != null ? request.getUrl().toString() : "";
            if (error.getErrorCode() == WebViewClient.ERROR_UNSUPPORTED_SCHEME) {
                if (keepOAuthIntentInWebView(failing)) return;
                leaveWebView(view, failing);
                return;
            }
            showLoadError();
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            if (errorCode == WebViewClient.ERROR_UNSUPPORTED_SCHEME) {
                if (keepOAuthIntentInWebView(failingUrl)) return;
                leaveWebView(view, failingUrl);
                return;
            }
            showLoadError();
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            if (request == null || errorResponse == null || !request.isForMainFrame()) return;
            if (errorResponse.getStatusCode() >= 500) showLoadError();
        }
    }

    private final class SilvanWebChromeClient extends WebChromeClient {
        @Override
        public void onGeolocationPermissionsShowPrompt(
                String origin,
                GeolocationPermissions.Callback callback
        ) {
            Uri uri = Uri.parse(origin);
            if (!isTrustedWebOrigin(uri)) {
                callback.invoke(origin, false, false);
                return;
            }
            if (hasLocationPermission()) {
                callback.invoke(origin, true, false);
                return;
            }
            geolocationOrigin = origin;
            geolocationCallback = callback;
            ActivityCompat.requestPermissions(
                    MainActivity.this,
                    new String[] {
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    },
                    LOCATION_PERMISSION_REQUEST
            );
        }

        @Override
        public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> filePathCallback,
                FileChooserParams params
        ) {
            if (fileChooserCallback != null) {
                fileChooserCallback.onReceiveValue(null);
            }
            fileChooserCallback = filePathCallback;
            pendingChooserParams = params;
            if (params != null && params.isCaptureEnabled()) {
                return startCameraCaptureOrAskPermission(params);
            }
            if (!launchGalleryChooser(params)) {
                Toast.makeText(MainActivity.this, "Galeri açılamadı.", Toast.LENGTH_LONG).show();
                cancelFileChooser();
            }
            return true;
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(() -> handleWebCameraPermissionRequest(request));
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (webPermissionRequest == request) {
                webPermissionRequest = null;
            }
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                return false;
            }
            String hitUrl = view.getHitTestResult() != null ? view.getHitTestResult().getExtra() : null;
            if (hitUrl != null && !hitUrl.isEmpty()) {
                Uri hitUri = Uri.parse(hitUrl);
                if (isGoogleAuthorizeUrl(hitUri)) {
                    openOAuthInCustomTab(hitUrl);
                    return false;
                }
                if (isTrustedWebOrigin(hitUri)) {
                    view.loadUrl(hitUrl);
                    return false;
                }
                openExternalOrApp(hitUrl);
                return false;
            }
            WebView popup = new WebView(view.getContext());
            popup.setWebViewClient(new WebViewClient() {
                private void intercept(WebView v, String url) {
                    if (url == null || url.startsWith("about:")) return;
                    Uri uri = Uri.parse(url);
                    if (isGoogleAuthorizeUrl(uri)) {
                        openOAuthInCustomTab(url);
                        v.stopLoading();
                        return;
                    }
                    if (isTrustedWebOrigin(uri)) {
                        MainActivity.this.webView.loadUrl(url);
                        v.stopLoading();
                        return;
                    }
                    openExternalOrApp(url);
                    v.stopLoading();
                }

                @Override
                public void onPageStarted(WebView v, String url, Bitmap favicon) {
                    intercept(v, url);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                    intercept(v, request.getUrl().toString());
                    return true;
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView v, String url) {
                    intercept(v, url);
                    return true;
                }
            });
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(popup);
            resultMsg.sendToTarget();
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != FILE_CHOOSER_REQUEST) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (fileChooserCallback == null) {
            imageCaptureUri = null;
            videoCaptureUri = null;
            return;
        }
        Uri[] results = null;
        if (resultCode == RESULT_OK) {
            // Kamera EXTRA_OUTPUT dosyasını öne al; bazı OEM'ler thumbnail data.uri de döndürür.
            Uri captured = firstExistingCapture(imageCaptureUri, videoCaptureUri);
            if (captured != null) {
                results = new Uri[] { captured };
            } else if (data != null && data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                results = new Uri[count];
                for (int i = 0; i < count; i++) {
                    results[i] = data.getClipData().getItemAt(i).getUri();
                    persistReadPermission(results[i]);
                }
            } else if (data != null && data.getData() != null) {
                Uri uri = data.getData();
                persistReadPermission(uri);
                results = new Uri[] { uri };
            }
        }
        fileChooserCallback.onReceiveValue(results);
        fileChooserCallback = null;
        pendingChooserParams = null;
        imageCaptureUri = null;
        videoCaptureUri = null;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == LOCATION_PERMISSION_REQUEST && geolocationCallback != null) {
            boolean granted = hasLocationPermission();
            geolocationCallback.invoke(geolocationOrigin, granted, false);
            geolocationCallback = null;
            geolocationOrigin = null;
            return;
        }
        if (requestCode == CAMERA_PERMISSION_REQUEST) {
            if (!hasCameraPermission()) {
                showCameraDeniedMessage();
                cancelFileChooser();
                return;
            }
            WebChromeClient.FileChooserParams params = pendingChooserParams;
            if (!launchCameraCapture(params)) {
                Toast.makeText(this, "Kamera açılamadı. Galeriden seçebilirsiniz.", Toast.LENGTH_LONG).show();
                cancelFileChooser();
            }
            return;
        }
        if (requestCode == WEB_CAMERA_PERMISSION_REQUEST) {
            PermissionRequest request = webPermissionRequest;
            webPermissionRequest = null;
            if (request == null) return;
            if (hasCameraPermission()) {
                request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
            } else {
                showCameraDeniedMessage();
                request.deny();
            }
            return;
        }
        if (requestCode == WEB_MIC_PERMISSION_REQUEST) {
            PermissionRequest request = webPermissionRequest;
            webPermissionRequest = null;
            if (request == null) return;
            if (!hasRecordPermission()) {
                showMicDeniedMessage();
                request.deny();
                return;
            }
            boolean wantsCamera = false;
            for (String resource : request.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                    wantsCamera = true;
                    break;
                }
            }
            grantWebCaptureResources(request, wantsCamera, true);
            return;
        }
        if (requestCode == NOTIFICATION_PERMISSION_REQUEST) {
            return;
        }
    }

    private boolean hasCameraPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean startCameraCaptureOrAskPermission(WebChromeClient.FileChooserParams params) {
        if (!hasCameraPermission()) {
            ActivityCompat.requestPermissions(
                    this,
                    new String[] { Manifest.permission.CAMERA },
                    CAMERA_PERMISSION_REQUEST
            );
            return true;
        }
        if (!launchCameraCapture(params)) {
            Toast.makeText(this, "Kamera açılamadı. Galeriden seçebilirsiniz.", Toast.LENGTH_LONG).show();
            cancelFileChooser();
            return true;
        }
        return true;
    }

    private void handleWebCameraPermissionRequest(PermissionRequest request) {
        if (request == null) return;
        Uri origin = Uri.parse(request.getOrigin() != null ? request.getOrigin().toString() : "");
        if (!isTrustedWebOrigin(origin)) {
            request.deny();
            return;
        }
        boolean wantsCamera = false;
        boolean wantsMic = false;
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                wantsCamera = true;
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                // Sesli sohbet: mikrofon isteği de karşılanır.
                wantsMic = true;
            }
        }
        if (!wantsCamera && !wantsMic) {
            request.deny();
            return;
        }
        if (wantsMic) {
            boolean cameraOk = !wantsCamera || hasCameraPermission();
            if (hasRecordPermission() && cameraOk) {
                grantWebCaptureResources(request, wantsCamera, wantsMic);
                return;
            }
            webPermissionRequest = request;
            // Kamera da isteniyorsa ikisini birlikte iste: yalnız mikrofon
            // istenirse kamerasız bir izin çıkar ve getUserMedia başarısız olur.
            String[] asked = (wantsCamera && !hasCameraPermission())
                    ? new String[] { Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA }
                    : new String[] { Manifest.permission.RECORD_AUDIO };
            ActivityCompat.requestPermissions(this, asked, WEB_MIC_PERMISSION_REQUEST);
            return;
        }
        if (hasCameraPermission()) {
            request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
            return;
        }
        webPermissionRequest = request;
        ActivityCompat.requestPermissions(
                this,
                new String[] { Manifest.permission.CAMERA },
                WEB_CAMERA_PERMISSION_REQUEST
        );
    }

    /** Kamera/mikrofon haklarından yalnızca verilmiş olanları WebView'e devreder. */
    private void grantWebCaptureResources(PermissionRequest request, boolean camera, boolean mic) {
        java.util.ArrayList<String> grants = new java.util.ArrayList<>();
        if (camera && hasCameraPermission()) grants.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        if (mic && hasRecordPermission()) grants.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
        if (grants.isEmpty()) {
            request.deny();
            return;
        }
        request.grant(grants.toArray(new String[0]));
    }

    /**
     * Uygulamanın kendisi bir ses kaydı açabiliyor mu? Açıp hemen kapatır;
     * hiçbir ses okunmaz. Dönen metin doğrudan tanı satırına yazılıyor.
     */
    private String probeAudioRecord() {
        if (!hasRecordPermission()) return "izin-yok";
        AudioRecord recorder = null;
        try {
            int minBuffer = AudioRecord.getMinBufferSize(
                    16000,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT);
            if (minBuffer <= 0) return "tampon-yok:" + minBuffer;
            recorder = new AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    16000,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    minBuffer);
            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) return "kurulamadi";
            recorder.startRecording();
            int state = recorder.getRecordingState();
            recorder.stop();
            return state == AudioRecord.RECORDSTATE_RECORDING ? "acildi" : "baslamadi:" + state;
        } catch (SecurityException error) {
            return "guvenlik-reddi";
        } catch (Throwable error) {
            return "hata:" + error.getClass().getSimpleName();
        } finally {
            if (recorder != null) {
                try {
                    recorder.release();
                } catch (Throwable ignored) {
                    // Bırakılamayan kayıt nesnesi tanıyı engellemesin.
                }
            }
        }
    }

    private boolean hasRecordPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
    }

    private void showMicDeniedMessage() {
        boolean canAskAgain = ActivityCompat.shouldShowRequestPermissionRationale(
                this,
                Manifest.permission.RECORD_AUDIO
        );
        AlertDialog.Builder dialog = new AlertDialog.Builder(this)
                .setTitle("Mikrofon izni gerekli")
                .setMessage(
                        "Sesli konuşma özelliği için mikrofon iznini verin. İzin yoksa mesajınızı yazarak da gönderebilirsiniz."
                )
                .setNegativeButton("Tamam", null);
        if (!canAskAgain) {
            dialog.setPositiveButton("Ayarlar", (d, w) -> {
                Intent settings = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                settings.setData(Uri.fromParts("package", getPackageName(), null));
                startActivity(settings);
            });
        }
        dialog.show();
    }

    private void cancelFileChooser() {
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(null);
        }
        fileChooserCallback = null;
        pendingChooserParams = null;
        imageCaptureUri = null;
        videoCaptureUri = null;
    }

    private void showCameraDeniedMessage() {
        boolean canAskAgain = ActivityCompat.shouldShowRequestPermissionRationale(
                this,
                Manifest.permission.CAMERA
        );
        AlertDialog.Builder dialog = new AlertDialog.Builder(this)
                .setTitle("Kamera izni gerekli")
                .setMessage(
                        "Fotoğraf çekmek için kamera iznini verin. İzin yoksa galeriden seçebilirsiniz."
                )
                .setNegativeButton("Tamam", null);
        if (!canAskAgain) {
            dialog.setPositiveButton("Ayarlar", (d, w) -> {
                Intent settings = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                settings.setData(Uri.fromParts("package", getPackageName(), null));
                startActivity(settings);
            });
        }
        dialog.show();
    }

    private boolean launchCameraCapture(WebChromeClient.FileChooserParams params) {
        String[] acceptTypes = params != null ? normalizeAcceptTypes(params.getAcceptTypes()) : new String[0];
        boolean videos = acceptsVideo(acceptTypes);
        boolean images = acceptsImage(acceptTypes);
        imageCaptureUri = null;
        videoCaptureUri = null;
        Intent intent = videos && !images
                ? buildCaptureIntent(MediaStore.ACTION_VIDEO_CAPTURE, "mp4", false)
                : buildCaptureIntent(MediaStore.ACTION_IMAGE_CAPTURE, "jpg", true);
        if (intent == null) return false;
        try {
            startActivityForResult(intent, FILE_CHOOSER_REQUEST);
            return true;
        } catch (Exception ignored) {
            imageCaptureUri = null;
            videoCaptureUri = null;
            return false;
        }
    }

    private boolean launchGalleryChooser(WebChromeClient.FileChooserParams params) {
        imageCaptureUri = null;
        videoCaptureUri = null;
        String[] acceptTypes = params != null ? normalizeAcceptTypes(params.getAcceptTypes()) : new String[0];
        if (acceptTypes.length == 0) {
            acceptTypes = new String[] { "image/*", "video/*" };
        }
        boolean allowMultiple =
            params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;

        try {
            startActivityForResult(buildGalleryIntent(acceptTypes, allowMultiple), FILE_CHOOSER_REQUEST);
            return true;
        } catch (Exception ignored) {
            try {
                Intent documents = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                documents.addCategory(Intent.CATEGORY_OPENABLE);
                documents.addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                );
                documents.setType(acceptTypes.length == 1 ? acceptTypes[0] : "*/*");
                if (acceptTypes.length > 1) {
                    documents.putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes);
                }
                documents.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple);
                startActivityForResult(Intent.createChooser(documents, "Galeriden seç"), FILE_CHOOSER_REQUEST);
                return true;
            } catch (Exception alsoIgnored) {
                if (params != null) {
                    try {
                        startActivityForResult(
                                Intent.createChooser(params.createIntent(), "Galeriden seç"),
                                FILE_CHOOSER_REQUEST
                        );
                        return true;
                    } catch (Exception ignoredCreate) {
                        return false;
                    }
                }
                return false;
            }
        }
    }

    /** Android 13+ Photo Picker yalnızca görsel içindir; reklamlar image+video kabul ettiği için GET_CONTENT kullanılır. */
    private Intent buildGalleryIntent(String[] acceptTypes, boolean allowMultiple) {
        boolean imagesOnly = acceptsImage(acceptTypes) && !acceptsVideo(acceptTypes);
        if (Build.VERSION.SDK_INT >= 33 && imagesOnly) {
            try {
                Intent picker = new Intent(MediaStore.ACTION_PICK_IMAGES);
                if (allowMultiple) {
                    picker.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(10, MediaStore.getPickImagesMaxLimit()));
                }
                return picker;
            } catch (Exception ignored) {
                // OEM Photo Picker yoksa GET_CONTENT.
            }
        }
        Intent content = new Intent(Intent.ACTION_GET_CONTENT);
        content.addCategory(Intent.CATEGORY_OPENABLE);
        content.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (acceptTypes.length == 1) {
            content.setType(acceptTypes[0]);
        } else {
            content.setType("*/*");
            content.putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes);
        }
        content.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple);
        return Intent.createChooser(content, "Galeriden seç");
    }

    private Intent buildCaptureIntent(String action, String extension, boolean photo) {
        try {
            Uri uri = createCaptureUri(extension);
            if (uri == null) return null;
            if (photo) imageCaptureUri = uri;
            else videoCaptureUri = uri;
            Intent intent = new Intent(action);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            for (ResolveInfo info : getPackageManager().queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)) {
                grantUriPermission(
                        info.activityInfo.packageName,
                        uri,
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION
                );
            }
            return intent;
        } catch (Exception ignored) {
            return null;
        }
    }

    private Uri firstExistingCapture(Uri... uris) {
        for (Uri uri : uris) {
            if (uri == null) continue;
            try (android.os.ParcelFileDescriptor fd = getContentResolver().openFileDescriptor(uri, "r")) {
                if (fd != null && fd.getStatSize() > 0) return uri;
            } catch (Exception ignored) {
                // Boş veya okunamayan yakalama dosyası.
            }
        }
        return null;
    }

    private Uri createCaptureUri(String extension) {
        File dir = new File(getCacheDir(), "capture");
        if (!dir.exists() && !dir.mkdirs()) return null;
        File file = new File(dir, "capture-" + System.currentTimeMillis() + "." + extension);
        try {
            if (!file.exists() && !file.createNewFile()) return null;
        } catch (Exception ignored) {
            return null;
        }
        return FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", file);
    }

    private boolean acceptsImage(String[] types) {
        for (String type : types) {
            if (type.startsWith("image/") || "*/*".equals(type)) return true;
        }
        return types.length == 0;
    }

    private boolean acceptsVideo(String[] types) {
        for (String type : types) {
            if (type.startsWith("video/") || "*/*".equals(type)) return true;
        }
        return false;
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacks(loadTimeout);
        mainHandler.removeCallbacks(authWatchdog);
        super.onDestroy();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    /**
     * Radix tabanlı diyalog/sheet/popover gibi sayfa-içi katmanlar (galeri
     * büyütme, yorum formu vb.) tarayıcı geçmişine kendi girdilerini eklemez;
     * donanım geri tuşu doğrudan işletim sistemine gider. Bu yüzden geri
     * tuşuna basıldığında önce açık bir katman olup olmadığını kontrol edip
     * varsa Escape tuşu simüle ederek kapatıyoruz — sayfa/uygulama
     * gezinmesine geçmeden önce "bir adım geri" davranışı böyle sağlanıyor.
     */
    private static final String CLOSE_OPEN_OVERLAY_JS =
            "(function(){"
            + "var el = document.querySelector('[data-state=\"open\"][role=\"dialog\"],[data-state=\"open\"][role=\"alertdialog\"]');"
            + "if(!el) return 'none';"
            + "document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', code:'Escape', bubbles:true, cancelable:true}));"
            + "return 'closed';"
            + "})();";

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (errorOverlay != null && errorOverlay.getVisibility() == View.VISIBLE) {
            super.onBackPressed();
            return;
        }
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(CLOSE_OPEN_OVERLAY_JS, (String result) -> {
            if (result != null && result.contains("closed")) return;
            if (webView.canGoBack()) {
                webView.goBack();
                return;
            }
            String currentUrl = webView.getUrl();
            if (!isHomeUrl(currentUrl)) {
                webView.loadUrl(APP_URL);
                return;
            }
            super.onBackPressed();
        });
    }

    private boolean isHomeUrl(String url) {
        if (url == null) return true;
        Uri uri = Uri.parse(url);
        if (!isTrustedWebOrigin(uri)) return true;
        String path = uri.getPath();
        return path == null || path.isEmpty() || "/".equals(path);
    }

    private final class SilvanNativeBridge {
        /**
         * Mikrofonun neden açılmadığını JAVA tarafından ölçer.
         *
         * NEDEN: WebView'de getUserMedia NotReadableError veriyor ama aynı
         * cihazda Chrome ve WhatsApp mikrofonu sorunsuz açıyor; uygulama
         * silinip yeniden kurulduğunda da değişmiyor. Web tarafından
         * bakınca WebView'in içi görünmüyor: izin gerçekten var mı, kaydı
         * açan kim engelliyor, hangi WebView sürümü çalışıyor bilinmiyor.
         * Bu köprü o üç soruyu ölçerek cevaplıyor.
         *
         * AudioRecord yalnızca AÇILIP hemen kapatılıyor; ses kaydedilmiyor,
         * hiçbir veri okunmuyor, hiçbir yere gönderilmiyor.
         */
        @JavascriptInterface
        public String micDiagnostics() {
            JSONObject out = new JSONObject();
            try {
                out.put("izin", hasRecordPermission() ? "granted" : "denied");
                // WebView sağlayıcısı API 26'dan beri okunabiliyor; minSdk 24
                // olduğu için sürüm korumalı.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    try {
                        PackageInfo webView = WebView.getCurrentWebViewPackage();
                        out.put("webviewPaket", webView == null ? "?" : webView.packageName);
                        out.put("webviewSurum", webView == null ? "?" : webView.versionName);
                    } catch (Throwable error) {
                        out.put("webviewPaket", "okunamadi");
                    }
                }
                out.put("javaKayit", probeAudioRecord());
            } catch (JSONException error) {
                return "{}";
            }
            return out.toString();
        }

        @JavascriptInterface
        public void openMaps(final String url) {
            if (!isExternalMapsUrl(url)) return;
            runOnUiThread(() -> openExternalOrApp(url));
        }

        @JavascriptInterface
        public void openOAuth(final String url) {
            if (!isGoogleAuthorizeUrl(Uri.parse(url))) return;
            runOnUiThread(() -> openOAuthInCustomTab(url));
        }

        /**
         * İşletme sayfası paylaşımı. Android WebView, Web Share API'yi
         * (navigator.share) desteklemiyor; bu köprü sistemin kendi paylaşım
         * penceresini açar. targetPackage izin listesindeyse (ör. Instagram)
         * doğrudan o uygulamaya gönderilir; kurulu değilse sistem penceresine
         * düşülür.
         */
        @JavascriptInterface
        public void shareText(final String subject, final String text, final String targetPackage) {
            runOnUiThread(() -> shareTextNative(subject, text, targetPackage));
        }

        @JavascriptInterface
        public void showNotification(final String title, final String body) {
            runOnUiThread(() -> postOrderNotification(title, body));
        }

        @JavascriptInterface
        public void requestNotifications() {
            runOnUiThread(() -> requestNotificationPermissionIfNeeded());
        }

        /**
         * Bu build, Google'ın güncel Credential Manager API'siyle uygulama içi
         * hesap seçimi yapabiliyor mu? Eski build'lerde bu köprü yok; web tarafı
         * o zaman doğrudan tarayıcı akışını kullanır. Adı kasıtlı olarak eski
         * `supportsNativeGoogleSignIn`'den farklı: eski build'ler kullanımdan
         * kaldırılmış GoogleSignInClient'ı çağırıyordu ve sessizce başarısız
         * oluyordu, web'in onları native sanmaması gerekiyor.
         */
        @JavascriptInterface
        public boolean supportsCredentialManagerGoogleSignIn() {
            return true;
        }

        @JavascriptInterface
        public void signInWithGoogleCredentialManager() {
            runOnUiThread(MainActivity.this::startNativeGoogleSignIn);
        }

        /**
         * Web tarafı kendi adımlarını (Supabase çağrısı, hata, tamamlanma) aynı
         * tanı raporuna yazar. Böylece tek ekranda "native nereye kadar geldi,
         * web nereden devam etti" zinciri bütün olarak görünür.
         */
        @JavascriptInterface
        public void logAuthStep(final String step) {
            traceAuth("web · " + safeText(step));
        }

        /** Web akışı bitti; gözcüyü durdurur, kayıt logcat'te kalır. */
        @JavascriptInterface
        public void finishAuthDiagnostics(final String outcome) {
            traceAuth("web · akış bitti: " + safeText(outcome));
            disarmAuthWatchdog();
        }
    }

    private boolean loadIncomingOAuthIntent(Intent intent) {
        if (intent == null || webView == null) return false;
        String https = httpsUrlForOAuthCallback(intent.getData());
        if (https == null) return false;
        pageReady = false;
        hideErrorOverlay();
        if (loadingOverlay != null) loadingOverlay.setVisibility(View.VISIBLE);
        webView.loadUrl(https);
        scheduleLoadTimeout();
        return true;
    }

    private String httpsUrlForOAuthCallback(Uri uri) {
        if (uri == null) return null;
        String scheme = uri.getScheme();
        if ("silvancebimde".equalsIgnoreCase(scheme) && "oauth".equalsIgnoreCase(uri.getHost())) {
            StringBuilder next = new StringBuilder("https://uygulamamcebimde.online/auth");
            if (uri.getEncodedQuery() != null && !uri.getEncodedQuery().isEmpty()) {
                next.append('?').append(uri.getEncodedQuery());
            }
            return next.toString();
        }
        if ("https".equalsIgnoreCase(scheme) && isTrustedWebOrigin(uri)) {
            String path = uri.getPath();
            if (path != null && path.startsWith("/auth")) return uri.toString();
        }
        return null;
    }

    private long lastOAuthLaunchAt;
    private String lastOAuthUrl;

    private void openOAuthInCustomTab(String url) {
        if (url == null || url.isEmpty()) return;
        long now = System.currentTimeMillis();
        if (url.equals(lastOAuthUrl) && now - lastOAuthLaunchAt < 1500) return;
        lastOAuthUrl = url;
        lastOAuthLaunchAt = now;
        try {
            CustomTabsIntent.Builder builder = new CustomTabsIntent.Builder();
            builder.setShowTitle(true);
            builder.setShareState(CustomTabsIntent.SHARE_STATE_OFF);
            CustomTabsIntent intent = builder.build();
            String customTabsPackage = CustomTabsClient.getPackageName(this, null);
            if (customTabsPackage != null) {
                intent.intent.setPackage(customTabsPackage);
            }
            intent.launchUrl(this, Uri.parse(url));
        } catch (Exception ignored) {
            try {
                Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                view.addCategory(Intent.CATEGORY_BROWSABLE);
                view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(view);
            } catch (Exception alsoIgnored) {
                Toast.makeText(this, "Google girişi için tarayıcı açılamadı.", Toast.LENGTH_LONG).show();
            }
        }
    }

    /**
     * Google hesap seçimini tamamen uygulama içinde yapar — Chrome Custom Tab'a
     * hiç çıkılmaz, dolayısıyla "otomatik uygulamaya dönmüyor" sorunu bu yolda
     * yapısal olarak imkansız.
     *
     * Credential Manager, Google'ın güncel ve desteklenen yolu. Önceki sürüm
     * com.google.android.gms.auth.api.signin (GoogleSignInClient) kullanıyordu;
     * o API kullanımdan kaldırıldı ve hesap seçildikten sonra ID token
     * üretmeden başarısız oluyordu. Yapılandırma (Web istemci kimliği, paket
     * adı, imza SHA-1'i, Supabase audience) tek tek doğrulandığı için geriye
     * API'nin kendisi kalmıştı.
     */
    private void startNativeGoogleSignIn() {
        beginAuthTrace();
        try {
            if (credentialManager == null) {
                credentialManager = CredentialManager.create(this);
                traceAuth("2) CredentialManager oluşturuldu (alanda tutuluyor).");
            } else {
                traceAuth("2) Mevcut CredentialManager yeniden kullanıldı.");
            }
            GetSignInWithGoogleOption option =
                    new GetSignInWithGoogleOption.Builder(GOOGLE_WEB_CLIENT_ID).build();
            GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(option)
                    .build();
            traceAuth("3) İstek hazır. Client ID: " + shortClientId());
            armAuthWatchdog();
            credentialManager.getCredentialAsync(
                    this,
                    request,
                    null,
                    ContextCompat.getMainExecutor(this),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse response) {
                            disarmAuthWatchdog();
                            traceAuth("5) onResult geldi — hesap seçimi tamamlandı.");
                            handleGoogleCredential(response == null ? null : response.getCredential());
                        }

                        @Override
                        public void onError(GetCredentialException error) {
                            disarmAuthWatchdog();
                            traceAuth("5) onError geldi.");
                            traceAuth("   sınıf : " + error.getClass().getName());
                            traceAuth("   tür   : " + safeText(error.getType()));
                            traceAuth("   mesaj : " + safeText(error.getMessage()));
                            if (error instanceof GetCredentialCancellationException
                                    && !isAccountProblemDisguisedAsCancel(error.getMessage())) {
                                // Kullanıcı vazgeçti: boş token "vazgeçildi" demek,
                                // tanı penceresi açmaya gerek yok.
                                traceAuth("6) Kullanıcı hesap seçmeden vazgeçti.");
                                deliverGoogleIdTokenToWebView(null);
                                return;
                            }
                            // Hesap yok, Play Services eski, yapılandırma eksik…
                            // Sessizce ölmek yerine web'e bildir; o hem tarayıcı
                            // akışına düşer hem sebebi sistem hata kaydına yazar.
                            reportGoogleNativeSignInUnavailable(
                                    error.getClass().getSimpleName() + ": " + error.getMessage());
                        }
                    });
            traceAuth("4) getCredentialAsync çağrıldı, yanıt bekleniyor.");
        } catch (Throwable error) {
            disarmAuthWatchdog();
            traceAuth("HATA: istek kurulurken " + error.getClass().getName()
                    + ": " + safeText(error.getMessage()));
            reportGoogleNativeSignInUnavailable(
                    error.getClass().getSimpleName() + ": " + error.getMessage());
        }
    }

    /**
     * Play Services, cihazdaki Google hesabının yeniden doğrulanması
     * gerektiğinde ("[16] Account reauth failed") bunu iptal gibi bildiriyor:
     * sınıf GetCredentialCancellationException, tür TYPE_USER_CANCELED. Oysa
     * kullanıcı vazgeçmedi. Bunu vazgeçme saymak girişin ekranda hiçbir iz
     * bırakmadan ölmesi demekti — ne hata, ne tarayıcı yedeği. Böyle bir
     * mesaj görünce yedek akışa düşülür ve sebep kullanıcıya bildirilir.
     */
    private boolean isAccountProblemDisguisedAsCancel(String message) {
        if (message == null || message.isEmpty()) return false;
        String lower = message.toLowerCase(java.util.Locale.ROOT);
        return lower.contains("reauth") || lower.contains("[16]");
    }

    private void handleGoogleCredential(Credential credential) {
        traceAuth("6) Kimlik bilgisi türü: "
                + (credential == null ? "null" : credential.getType())
                + " / sınıf: " + (credential == null ? "null" : credential.getClass().getName()));
        if (!(credential instanceof CustomCredential)
                || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
            reportGoogleNativeSignInUnavailable(
                    "Beklenmeyen kimlik bilgisi türü: "
                            + (credential == null ? "null" : credential.getType()));
            return;
        }
        String idToken;
        try {
            idToken = GoogleIdTokenCredential
                    .createFrom(((CustomCredential) credential).getData())
                    .getIdToken();
        } catch (Throwable error) {
            traceAuth("   createFrom hatası: " + error.getClass().getName()
                    + ": " + safeText(error.getMessage()));
            reportGoogleNativeSignInUnavailable(
                    "ID token çözülemedi: " + error.getClass().getSimpleName());
            return;
        }
        if (idToken == null || idToken.isEmpty()) {
            reportGoogleNativeSignInUnavailable("Kimlik bilgisi geldi ama ID token boş");
            return;
        }
        traceAuth("7) ID token çözüldü (" + idToken.length() + " karakter).");
        deliverGoogleIdTokenToWebView(idToken);
    }

    /**
     * Native giriş bu yapılandırmada kullanılamıyor — web tarafı bunu alınca
     * tarayıcı tabanlı Google akışını başlatır, böylece kullanıcı hiçbir zaman
     * sessiz bir çıkmazda kalmaz. Sebep aynı anda ekrandaki tanı raporuna da
     * yazılır; cihazda logcat okumak mümkün olmayabiliyor.
     */
    private void reportGoogleNativeSignInUnavailable(String reason) {
        traceAuth("SONUÇ: native giriş kullanılamadı — " + safeText(reason));
        if (webView == null) {
            traceAuth("WebView yok, yedek akış bildirilemedi.");
            return;
        }
        String script = wrapBridgeCall(
                "__onNativeGoogleSignInUnavailable", escapeForJs(reason));
        runOnUiThread(() -> webView.evaluateJavascript(script, value ->
                traceAuth("   yedek akış köprüsü yanıtı: " + unquote(value))));
    }

    /** idToken null/boşsa JS tarafı bunu "kullanıcı vazgeçti" olarak yorumlar. */
    private void deliverGoogleIdTokenToWebView(String idToken) {
        final boolean cancelled = idToken == null || idToken.isEmpty();
        if (webView == null) {
            traceAuth("WebView yok, token iletilemedi.");
            return;
        }
        traceAuth("8) " + (cancelled ? "İptal bildirimi" : "ID token") + " web'e iletiliyor.");
        String script = wrapBridgeCall("__onNativeGoogleSignIn", escapeForJs(idToken));
        runOnUiThread(() -> webView.evaluateJavascript(script, value -> {
            String status = unquote(value);
            traceAuth("9) JS köprüsü yanıtı: " + status);
            if (cancelled || !"ILETILDI".equals(status)) return;
            // Web tarafı Supabase'e gidiyor; oradan da ses çıkmazsa logcat'e düşsün.
            armAuthWatchdog();
        }));
    }

    /**
     * JS köprüsünü çağırırken sonucu geri döndürür: alıcı fonksiyon sayfada
     * tanımlı mı, çağrı hata attı mı — {@code evaluateJavascript} geri
     * çağrısında görülür. Eskiden çağrı ateşlenip unutuluyordu, bu yüzden
     * "native token üretti ama web hiç almadı" durumu görünmezdi.
     */
    private String wrapBridgeCall(String handler, String argument) {
        return "(function(){try{"
                + "if(typeof window." + handler + "!=='function')return 'KOPRU_YOK';"
                + "window." + handler + "('" + argument + "');"
                + "return 'ILETILDI';"
                + "}catch(e){return 'JS_HATASI:'+e;}})();";
    }

    private String escapeForJs(String value) {
        if (value == null) return "";
        return value.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ").replace("\r", " ");
    }

    private String unquote(String value) {
        if (value == null) return "null";
        String trimmed = value.trim();
        if (trimmed.length() >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
            trimmed = trimmed.substring(1, trimmed.length() - 1);
        }
        return trimmed.replace("\\\"", "\"");
    }

    private String safeText(String value) {
        return value == null || value.isEmpty() ? "(boş)" : value;
    }

    private String shortClientId() {
        int dash = GOOGLE_WEB_CLIENT_ID.indexOf('-');
        return dash > 0 ? GOOGLE_WEB_CLIENT_ID.substring(0, dash) + "-… .apps.googleusercontent.com"
                : GOOGLE_WEB_CLIENT_ID;
    }

    // ---------------------------------------------------------------------
    // Tanı kaydı: native akışın hangi adımda durduğunu ölçer.
    // Aynı satırlar hem logcat'e (adb logcat -s SILVAN_AUTH) hem de kablo
    // gerekmeden ekrandaki kopyalanabilir pencereye düşer.
    // ---------------------------------------------------------------------

    private void beginAuthTrace() {
        authTraceStartedAt = System.currentTimeMillis();
        traceAuth("1) Native akış başlatıldı (Credential Manager).");
        traceAuth("   uygulama : " + packageVersion(getPackageName()));
        traceAuth("   cihaz    : " + Build.MANUFACTURER + " " + Build.MODEL
                + " · Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
        traceAuth("   Play Services : " + packageVersion("com.google.android.gms"));
        traceAuth("   Hesap seçici  : " + packageVersion("com.google.android.credentialmanager")
                + " / sistem: " + packageVersion("com.android.credentialmanager"));
        traceAuth("   İmza SHA-1    : " + signingCertificateSha1());
        traceAuth("   Kurulum kaynağı: " + installerName());
    }

    private void traceAuth(String line) {
        long elapsed = authTraceStartedAt == 0 ? 0 : System.currentTimeMillis() - authTraceStartedAt;
        Log.i(AUTH_TAG, elapsed + " ms · " + (line == null ? "" : line));
    }

    private void armAuthWatchdog() {
        mainHandler.removeCallbacks(authWatchdog);
        mainHandler.postDelayed(authWatchdog, AUTH_WATCHDOG_MS);
    }

    private void disarmAuthWatchdog() {
        mainHandler.removeCallbacks(authWatchdog);
    }

    private void onAuthWatchdogFired() {
        traceAuth("ZAMAN AŞIMI: " + (AUTH_WATCHDOG_MS / 1000)
                + " saniyede hiçbir sonuç gelmedi. Akış son satırdaki adımda takıldı.");
    }

    /**
     * Çalışan uygulamanın imza sertifikasının SHA-1'i. Google Cloud'daki
     * "Android" OAuth istemcisine kayıtlı parmak izi ile bu değer birebir
     * aynı değilse Credential Manager isteği reddeder. Play'den kurulan
     * sürüm Play App Signing anahtarıyla, doğrudan kurulan APK ise yükleme
     * anahtarıyla imzalıdır; ikisi farklıdır ve karışıklığın büyük kısmı
     * bundan çıkıyor. Ölçüp yazmak, tahmin etmekten iyidir.
     */
    private String signingCertificateSha1() {
        try {
            byte[] certificate;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                android.content.pm.SigningInfo info = getPackageManager()
                        .getPackageInfo(getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES)
                        .signingInfo;
                android.content.pm.Signature[] signatures = info.hasMultipleSigners()
                        ? info.getApkContentsSigners()
                        : info.getSigningCertificateHistory();
                certificate = signatures[0].toByteArray();
            } else {
                @SuppressWarnings("deprecation")
                android.content.pm.Signature[] signatures = getPackageManager()
                        .getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES)
                        .signatures;
                certificate = signatures[0].toByteArray();
            }
            byte[] digest = java.security.MessageDigest.getInstance("SHA-1").digest(certificate);
            StringBuilder hex = new StringBuilder(digest.length * 3);
            for (byte value : digest) {
                if (hex.length() > 0) hex.append(':');
                hex.append(String.format(java.util.Locale.ROOT, "%02X", value));
            }
            return hex.toString();
        } catch (Throwable ignored) {
            return "okunamadı";
        }
    }

    /** Play Store mu, doğrudan kurulum mu — tanı raporundaki SHA-1'i yorumlamak için. */
    private String installerName() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                String installer = getPackageManager()
                        .getInstallSourceInfo(getPackageName())
                        .getInstallingPackageName();
                return installer == null ? "doğrudan kurulum" : installer;
            }
            @SuppressWarnings("deprecation")
            String installer = getPackageManager().getInstallerPackageName(getPackageName());
            return installer == null ? "doğrudan kurulum" : installer;
        } catch (Throwable ignored) {
            return "bilinmiyor";
        }
    }

    private String packageVersion(String packageName) {
        try {
            return getPackageManager().getPackageInfo(packageName, 0).versionName;
        } catch (Exception ignored) {
            return "yok";
        }
    }

    private boolean shouldLeaveWebView(String url) {
        if (url == null || url.isEmpty()) return false;
        Uri uri = Uri.parse(url);
        if ("about".equals(uri.getScheme())) return false;
        if (isGoogleAuthorizeUrl(uri)) return true;
        if (isTrustedWebOrigin(uri)) return false;
        return true;
    }

    private boolean isTrustedWebOrigin(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme())) return false;
        String host = uri.getHost();
        if (host == null) return false;
        host = host.toLowerCase(java.util.Locale.ROOT);
        return APP_HOST.equals(host)
            || "uygulamamcebimde.online".equals(host)
            || "www.uygulamamcebimde.online".equals(host);
    }

    /** Google hesap seçici ve OAuth, SameSite çerezi için Chrome Custom Tabs’ta açılır. */
    private boolean isGoogleAuthorizeUrl(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        if (host == null) return false;
        host = host.toLowerCase(java.util.Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase(java.util.Locale.ROOT);
        if (host.equals("accounts.google.com")
                || host.endsWith(".accounts.google.com")
                || host.equals("accounts.google.com.tr")
                || host.equals("accounts.youtube.com")
                || host.equals("signin.google.com")) {
            return true;
        }
        if ("www.google.com".equals(host) || "google.com".equals(host)) {
            return path.contains("/o/oauth2")
                || path.contains("/signin")
                || path.contains("/accountchooser");
        }
        return false;
    }

    private void leaveWebView(WebView view, String url) {
        if (view == null) return;
        view.stopLoading();
        openExternalOrApp(url);
        view.post(() -> {
            if (view.canGoBack()) view.goBack();
        });
    }

    private static final java.util.Set<String> SHARE_TARGET_PACKAGES = new java.util.HashSet<>(
            java.util.Arrays.asList(
                    "com.instagram.android",
                    "com.whatsapp",
                    "org.telegram.messenger",
                    "com.facebook.katana",
                    "com.twitter.android"
            )
    );

    private void shareTextNative(String subject, String text, String targetPackage) {
        if (text == null || text.trim().isEmpty()) return;
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        if (subject != null && !subject.trim().isEmpty()) {
            send.putExtra(Intent.EXTRA_SUBJECT, subject);
        }
        if (targetPackage != null && SHARE_TARGET_PACKAGES.contains(targetPackage)) {
            Intent direct = new Intent(send);
            direct.setPackage(targetPackage);
            try {
                startActivity(direct);
                return;
            } catch (ActivityNotFoundException ignored) {
                // Uygulama kurulu değil: sistemin paylaşım penceresine düş.
            }
        }
        try {
            startActivity(Intent.createChooser(send, "Paylaş"));
        } catch (Exception ignored) {
            // Paylaşacak uygulama yoksa sessizce geç.
        }
    }

    /** intent://, tel:, mailto:, whatsapp:, geo: ve diğer harici adresleri dış uygulamaya verir. */
    private boolean openExternalOrApp(String rawUrl) {
        try {
            if (rawUrl == null || rawUrl.isEmpty()) return true;
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            if ("about".equals(scheme)) return false;
            if ("silvancebimde".equalsIgnoreCase(scheme)) {
                String https = httpsUrlForOAuthCallback(uri);
                if (https != null) {
                    webView.loadUrl(https);
                    return true;
                }
            }
            if (isGoogleAuthorizeUrl(uri)) {
                openOAuthInCustomTab(rawUrl);
                return true;
            }
            if (isTrustedWebOrigin(uri)) return false;

            if ("intent".equalsIgnoreCase(scheme)) {
                if (keepOAuthIntentInWebView(rawUrl)) return true;
                return openIntentUrl(rawUrl);
            }
            if (tryOpenGoogleMapsApp(rawUrl)) return true;

            Intent intent;
            if ("tel".equalsIgnoreCase(scheme)) {
                intent = new Intent(Intent.ACTION_DIAL, uri);
            } else if ("mailto".equalsIgnoreCase(scheme)) {
                intent = new Intent(Intent.ACTION_SENDTO, uri);
            } else if ("whatsapp".equalsIgnoreCase(scheme)) {
                intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.setPackage("com.whatsapp");
            } else {
                intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (Exception ignored) {
            try {
                if (rawUrl != null && rawUrl.toLowerCase(java.util.Locale.ROOT).startsWith("whatsapp:")) {
                    Intent store = new Intent(
                            Intent.ACTION_VIEW,
                            Uri.parse("https://play.google.com/store/apps/details?id=com.whatsapp")
                    );
                    store.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(store);
                }
            } catch (Exception alsoIgnored) {
                // Harici uygulama yoksa WebView içinde bilinmeyen şema yüklenmesin.
            }
            return true;
        }
    }

    private boolean tryOpenGoogleMapsApp(String rawUrl) {
        String geo = geoUriFromMapsUrl(rawUrl);
        if (geo == null) return false;
        try {
            Intent maps = new Intent(Intent.ACTION_VIEW, Uri.parse(geo));
            maps.setPackage("com.google.android.apps.maps");
            maps.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(maps);
            return true;
        } catch (Exception ignored) {
            try {
                Intent any = new Intent(Intent.ACTION_VIEW, Uri.parse(geo));
                any.addCategory(Intent.CATEGORY_BROWSABLE);
                any.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(any);
                return true;
            } catch (Exception alsoIgnored) {
                return false;
            }
        }
    }

    private String geoUriFromMapsUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return null;
        String lower = rawUrl.trim().toLowerCase(java.util.Locale.ROOT);
        if (lower.startsWith("geo:")) return rawUrl.trim();
        try {
            String toParse = rawUrl;
            if (lower.startsWith("intent://")) {
                String https = httpsFromIntentUrl(rawUrl);
                if (https == null) return null;
                toParse = https;
            }
            Uri uri = Uri.parse(toParse);
            String dest = uri.getQueryParameter("destination");
            if (dest == null) dest = uri.getQueryParameter("query");
            if (dest == null) dest = uri.getQueryParameter("q");
            if (dest == null) return null;
            dest = dest.trim();
            if (!dest.matches("-?\\d+(\\.\\d+)?\\s*,\\s*-?\\d+(\\.\\d+)?")) return null;
            String compact = dest.replaceAll("\\s+", "");
            return "geo:" + compact + "?q=" + Uri.encode(compact);
        } catch (Exception ignored) {
            return null;
        }
    }

    private boolean isExternalMapsUrl(String url) {
        if (url == null) return false;
        String lower = url.trim().toLowerCase(java.util.Locale.ROOT);
        if (lower.startsWith("geo:") || lower.startsWith("google.navigation:") || lower.startsWith("intent:")) {
            return true;
        }
        if (!lower.startsWith("https://")) return false;
        try {
            String host = Uri.parse(url).getHost();
            if (host == null) return false;
            host = host.toLowerCase(java.util.Locale.ROOT);
            return "www.google.com".equals(host)
                || "maps.google.com".equals(host)
                || "maps.app.goo.gl".equals(host)
                || host.endsWith(".google.com")
                || host.endsWith(".google.com.tr");
        } catch (Exception ignored) {
            return false;
        }
    }

    /**
     * Google hesap seçici sıkça {@code intent://…;package=com.android.chrome} üretir.
     * HTTPS yedeğini Chrome Custom Tabs’ta aç.
     */
    private boolean keepOAuthIntentInWebView(String rawUrl) {
        if (rawUrl == null) return false;
        String https = httpsFromIntentUrl(rawUrl);
        if (https != null && isGoogleAuthorizeUrl(Uri.parse(https))) {
            webView.stopLoading();
            openOAuthInCustomTab(https);
            return true;
        }
        String lower = rawUrl.toLowerCase(java.util.Locale.ROOT);
        boolean oauthIntent =
            lower.contains("accounts.google")
                || lower.contains("signin.google")
                || lower.contains("com.google.android.gms")
                || lower.contains("com.google.android.googlequicksearchbox");
        return oauthIntent;
    }

    private boolean isAllowedIntentFallback(String url) {
        if (url == null || url.isEmpty()) return false;
        String trimmed = url.trim();
        if (!trimmed.toLowerCase(java.util.Locale.ROOT).startsWith("https://")) return false;
        try {
            Uri uri = Uri.parse(trimmed);
            if (isTrustedWebOrigin(uri)) return true;
            if (isGoogleAuthorizeUrl(uri)) return true;
            return isExternalMapsUrl(trimmed);
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean openIntentUrl(String rawUrl) {
        String fallbackUrl = httpsFromIntentUrl(rawUrl);
        try {
            Intent intent = Intent.parseUri(rawUrl, Intent.URI_INTENT_SCHEME);
            if (intent.getStringExtra("browser_fallback_url") != null) {
                fallbackUrl = intent.getStringExtra("browser_fallback_url");
            }
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.setComponent(null);
            intent.setSelector(null);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException ignored) {
            // Haritalar kurulu değilse https yedek.
        } catch (Exception ignored) {
            // Bozuk intent:// adresi.
        }
        if (fallbackUrl != null && isAllowedIntentFallback(fallbackUrl)) {
            try {
                Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
                web.addCategory(Intent.CATEGORY_BROWSABLE);
                web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(web);
            } catch (Exception alsoIgnored) {
                // Tarayıcı da yoksa WebView içinde intent:// yüklenmesin.
            }
        }
        return true;
    }

    private String httpsFromIntentUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return null;
        String markerKey = "S.browser_fallback_url=";
        int idx = rawUrl.indexOf(markerKey);
        if (idx >= 0) {
            int start = idx + markerKey.length();
            int end = rawUrl.indexOf(';', start);
            if (end < 0) end = rawUrl.length();
            try {
                String decoded = Uri.decode(rawUrl.substring(start, end));
                if (isAllowedIntentFallback(decoded)) return decoded;
            } catch (Exception ignored) {
                // Bozuk yedek adres.
            }
        }
        if (!rawUrl.startsWith("intent://")) return null;
        int marker = rawUrl.indexOf("#Intent;");
        if (marker <= "intent://".length()) return null;
        String reconstructed = "https://" + rawUrl.substring("intent://".length(), marker);
        return isAllowedIntentFallback(reconstructed) ? reconstructed : null;
    }

    private String[] normalizeAcceptTypes(String[] rawTypes) {
        ArrayList<String> types = new ArrayList<>();
        if (rawTypes != null) {
            for (String raw : rawTypes) {
                if (raw == null) continue;
                String[] parts = raw.split(",");
                for (String part : parts) {
                    String type = part.trim().toLowerCase(java.util.Locale.ROOT);
                    if (type.isEmpty() || "*".equals(type) || ".*".equals(type)) continue;
                    if (type.startsWith(".")) {
                        String extension = type.substring(1);
                        if ("jpg".equals(extension) || "jpeg".equals(extension)) type = "image/jpeg";
                        else if ("png".equals(extension)) type = "image/png";
                        else if ("webp".equals(extension)) type = "image/webp";
                        else if ("gif".equals(extension)) type = "image/gif";
                        else if ("mp4".equals(extension)) type = "video/mp4";
                        else if ("mov".equals(extension)) type = "video/quicktime";
                        else if ("webm".equals(extension)) type = "video/webm";
                        // Belge uzantıları: ürün listesi aktarımı bunlarla
                        // çalışıyor. Eşlenmezlerse liste yalnızca görsel/video
                        // MIME'larıyla kalıyor ve indirilen .xlsx dosyaları
                        // (çoğu sağlayıcıda application/octet-stream) seçicide
                        // soluk görünüp seçilemiyordu.
                        else if ("xlsx".equals(extension))
                            type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
                        else if ("xls".equals(extension)) type = "application/vnd.ms-excel";
                        else if ("csv".equals(extension)) type = "text/csv";
                        else if ("txt".equals(extension)) type = "text/plain";
                        else if ("pdf".equals(extension)) type = "application/pdf";
                        // Tanımadığımız uzantıyı sessizce ATMIYORUZ: atmak,
                        // kullanıcının dosyasını seçilemez yapan sessiz bir
                        // kısıt üretiyordu. Her türü kabul edip doğru dosya
                        // kontrolünü web tarafına bırakmak daha güvenli.
                        else type = "*/*";
                    }
                    if (!types.contains(type)) types.add(type);
                }
            }
        }
        return types.toArray(new String[0]);
    }

    private void persistReadPermission(Uri uri) {
        try {
            getContentResolver().takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
            );
        } catch (Exception ignored) {
            // Galeri sağlayıcıları kalıcı izin vermeyebilir; anlık grant yeterlidir.
        }
    }

    private void applySafeAreaInsets() {
        View root = findViewById(R.id.root);
        if (root == null) return;
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
        ViewCompat.requestApplyInsets(root);
    }

    private void createOrderNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
                ORDER_CHANNEL_ID,
                getString(R.string.order_channel_name),
                NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription(getString(R.string.order_channel_desc));
        channel.enableVibration(true);
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(channel);
    }

    private void loadProductionApp() {
        pageReady = false;
        hideErrorOverlay();
        if (loadingOverlay != null) loadingOverlay.setVisibility(View.VISIBLE);
        webView.loadUrl(APP_URL);
        scheduleLoadTimeout();
    }

    private void retryProductionLoad() {
        loadProductionApp();
    }

    private void scheduleLoadTimeout() {
        mainHandler.removeCallbacks(loadTimeout);
        mainHandler.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
    }

    private void hideLoadingOverlay() {
        mainHandler.removeCallbacks(loadTimeout);
        if (loadingOverlay != null) loadingOverlay.setVisibility(View.GONE);
    }

    private void hideErrorOverlay() {
        if (errorOverlay != null) errorOverlay.setVisibility(View.GONE);
    }

    private void showLoadError() {
        if (pageReady) return;
        mainHandler.removeCallbacks(loadTimeout);
        if (loadingOverlay != null) loadingOverlay.setVisibility(View.GONE);
        if (errorOverlay != null) errorOverlay.setVisibility(View.VISIBLE);
    }

    private void requestNotificationPermissionIfNeeded() {
        if (askedNotificationPermission) return;
        if (Build.VERSION.SDK_INT < 33) return;
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        askedNotificationPermission = true;
        ActivityCompat.requestPermissions(
                this,
                new String[] { Manifest.permission.POST_NOTIFICATIONS },
                NOTIFICATION_PERMISSION_REQUEST
        );
    }

    /**
     * Telefonun pil yönetimi uygulamayı uykuya aldığında bildirim saatler sonra
     * düşebiliyor. Sunucu tarafında yapılabilecek hiçbir ayar bunu aşmıyor:
     * mesaj Google'a ulaşıyor, Google cihaza ulaştırmaya çalışıyor, ama işletim
     * sistemi uygulamayı uyandırmıyor. Tek çözüm kullanıcının uygulamayı pil
     * optimizasyonundan muaf tutması — WhatsApp'ın kurulumda istediği izin de
     * budur.
     *
     * Muafiyeti doğrudan isteyen izin (REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
     * Google Play politikasında kısıtlı ve yayından kaldırma sebebi olabiliyor.
     * Bu yüzden izin istenmiyor; kullanıcı sistemin kendi ayar ekranına
     * yönderiliyor. Sonuç aynı, politika riski yok.
     *
     * Xiaomi/Redmi/POCO, Huawei/Honor, Oppo/Realme ve Vivo/iQOO'da asıl engel
     * genelde bu stock ekran değil: bu üreticiler Android'in pil
     * optimizasyonundan TAMAMEN AYRI, kendi "otomatik başlatma / arka plan
     * kısıtlaması" ekranını kullanıyor ve bildirimleri çoğunlukla orası
     * kesiyor. O ekran da resmi bir Android API'si değil (üretici özel),
     * dolayısıyla "zaten açık mı" diye sorgulanamıyor — bu yüzden stock
     * muafiyet zaten varsa bile bu üreticilerde uyarı yine gösterilir.
     *
     * Uyarı ısrarcı değil: (agresif üretici olmayan telefonlarda) muafiyet
     * zaten varsa hiç çıkmaz, reddedilirse iki hafta boyunca bir daha çıkmaz.
     */
    private void maybeOfferBatteryExemption() {
        if (batteryPromptChecked) return;
        batteryPromptChecked = true;
        if (isFinishing() || isDestroyed()) return;

        // Bildirim izni henüz verilmediyse önce o soruluyor; iki diyalog
        // üst üste binmesin, uyarı bir sonraki açılışa kalsın.
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            batteryPromptChecked = false;
            return;
        }

        String aggressiveOem = aggressiveAutoStartManufacturer();
        PowerManager power = getSystemService(PowerManager.class);
        boolean alreadyExempt = power != null && power.isIgnoringBatteryOptimizations(getPackageName());
        if (alreadyExempt && aggressiveOem == null) return;

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long lastAsked = prefs.getLong(KEY_BATTERY_PROMPT_AT, 0L);
        if (lastAsked > 0 && now - lastAsked < BATTERY_PROMPT_INTERVAL_MS) return;
        prefs.edit().putLong(KEY_BATTERY_PROMPT_AT, now).apply();

        if (aggressiveOem != null) {
            boolean batteryAlreadyOk = alreadyExempt;
            new AlertDialog.Builder(this)
                    .setTitle(R.string.autostart_prompt_title)
                    .setMessage(R.string.autostart_prompt_body)
                    .setPositiveButton(R.string.autostart_prompt_open,
                            (dialog, which) -> {
                                boolean opened = openAutoStartSettings(aggressiveOem);
                                if (!opened && !batteryAlreadyOk) openBatteryOptimizationSettings();
                            })
                    .setNegativeButton(R.string.battery_prompt_later, null)
                    .show();
            return;
        }

        new AlertDialog.Builder(this)
                .setTitle(R.string.battery_prompt_title)
                .setMessage(R.string.battery_prompt_body)
                .setPositiveButton(R.string.battery_prompt_open,
                        (dialog, which) -> openBatteryOptimizationSettings())
                .setNegativeButton(R.string.battery_prompt_later, null)
                .show();
    }

    /**
     * `Build.MANUFACTURER`/`Build.BRAND` bilinen agresif üreticilerden birine
     * (alt markalar dâhil) mi ait? Değilse null döner, stock pil akışı sürer.
     */
    private String aggressiveAutoStartManufacturer() {
        String manufacturer = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
        String brand = Build.BRAND == null ? "" : Build.BRAND;
        String combined = (manufacturer + " " + brand).toLowerCase(java.util.Locale.ROOT);
        if (combined.contains("xiaomi") || combined.contains("redmi") || combined.contains("poco")) {
            return "xiaomi";
        }
        if (combined.contains("huawei") || combined.contains("honor")) return "huawei";
        if (combined.contains("oppo") || combined.contains("realme")) return "oppo";
        if (combined.contains("vivo") || combined.contains("iqoo")) return "vivo";
        return null;
    }

    /**
     * Üreticinin kendi "otomatik başlatma" ekranını açmayı dener. Üretici
     * yazılım sürümüne göre ekranın bileşen adı değişebiliyor; bilinen adaylar
     * sırayla denenir, ilk açılan kullanılır. Hiçbiri yoksa false döner —
     * çağıran taraf stock pil ayarına düşer.
     */
    private boolean openAutoStartSettings(String oem) {
        ComponentName[] candidates;
        switch (oem) {
            case "xiaomi":
                candidates = new ComponentName[] {
                        new ComponentName("com.miui.securitycenter",
                                "com.miui.permcenter.autostart.AutoStartManagementActivity"),
                        new ComponentName("com.miui.securitycenter",
                                "com.miui.permcenter.permissions.PermissionsEditorActivity"),
                };
                break;
            case "huawei":
                candidates = new ComponentName[] {
                        new ComponentName("com.huawei.systemmanager",
                                "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
                        new ComponentName("com.huawei.systemmanager",
                                "com.huawei.systemmanager.optimize.process.ProtectActivity"),
                };
                break;
            case "oppo":
                candidates = new ComponentName[] {
                        new ComponentName("com.coloros.safecenter",
                                "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
                        new ComponentName("com.coloros.safecenter",
                                "com.coloros.safecenter.startupapp.StartupAppListActivity"),
                        new ComponentName("com.oppo.safe",
                                "com.oppo.safe.permission.startup.StartupAppListActivity"),
                };
                break;
            case "vivo":
                candidates = new ComponentName[] {
                        new ComponentName("com.vivo.permissionmanager",
                                "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
                        new ComponentName("com.iqoo.secure",
                                "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
                };
                break;
            default:
                return false;
        }
        for (ComponentName candidate : candidates) {
            try {
                Intent intent = new Intent();
                intent.setComponent(candidate);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (ActivityNotFoundException | SecurityException ignored) {
                // Sıradaki adaya geç.
            }
        }
        return false;
    }

    /**
     * Önce pil optimizasyonu listesi denenir; bazı üretici ROM'larında o ekran
     * bulunmuyor, orada uygulama bilgisi ekranına düşülür (pil ayarı oradan bir
     * dokunuş uzakta).
     */
    private void openBatteryOptimizationSettings() {
        try {
            startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            return;
        } catch (ActivityNotFoundException ignored) {
            // Aşağıdaki yedek yola düşülür.
        }
        try {
            Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            details.setData(Uri.fromParts("package", getPackageName(), null));
            startActivity(details);
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, R.string.battery_prompt_failed, Toast.LENGTH_LONG).show();
        }
    }

    /**
     * WebView Web Push API'yi desteklemiyor; sunucunun kapalı-uygulama bildirimi
     * gönderebilmesi için FCM token'ını her sayfa yüklemesinde JS köprüsüne
     * bildirir (window.__onFcmToken, src/hooks/useFcmTokenBridge.tsx tarafında
     * tanımlanır). google-services.json eklenmemişse Firebase yapılandırılmamış
     * olur ve bu tamamen sessizce (çökmeden) atlanır.
     */
    /**
     * Duyuru yayınına abone olur.
     *
     * Bu, token kaydından bağımsız ve kasıtlı olarak giriş şartı taşımıyor:
     * token yalnızca giriş yapılmış kullanıcı için kaydediliyor, dolayısıyla
     * uygulamayı kurup giriş yapmamış telefonlar duyuruları hiç görmüyordu.
     * Konu aboneliği açılışta bir kez yapılıyor ve sunucu tek mesajı konuya
     * gönderdiğinde kurulu her uygulamaya ulaşıyor.
     *
     * Firebase abonelikleri kendi içinde saklıyor; her açılışta çağırmak
     * zararsız, ağ yoksa bağlantı gelince kendiliğinden tamamlanıyor.
     */
    private void subscribeToBroadcastTopic() {
        try {
            com.google.firebase.messaging.FirebaseMessaging.getInstance()
                    .subscribeToTopic(BROADCAST_TOPIC);
        } catch (Throwable ignored) {
            // Firebase yapılandırılmamış (google-services.json yok) — sessizce atla.
        }
    }

    private void syncFcmToken() {
        try {
            com.google.firebase.messaging.FirebaseMessaging.getInstance()
                    .getToken()
                    .addOnCompleteListener(task -> {
                        if (!task.isSuccessful() || task.getResult() == null) return;
                        String token = task.getResult();
                        String escaped = token.replace("\\", "\\\\").replace("'", "\\'");
                        String script = "window.__onFcmToken && window.__onFcmToken('" + escaped + "');";
                        runOnUiThread(() -> {
                            if (webView != null) webView.evaluateJavascript(script, null);
                        });
                    });
        } catch (Throwable ignored) {
            // Firebase yapılandırılmamış (google-services.json yok) — sessizce atla.
        }
    }

    private void postOrderNotification(String title, String body) {
        if (title == null || title.trim().isEmpty()) return;
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            requestNotificationPermissionIfNeeded();
            return;
        }
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, ORDER_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setContentTitle(title.trim())
                .setContentText(body == null ? "" : body.trim())
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH);
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.notify((int) System.currentTimeMillis(), builder.build());
        }
    }
}
