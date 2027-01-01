package app.orbitroyale.stellar;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String HOST = "orbit-royale.vercel.app";
    private static final String ARENA = "orbit-royale-play.vercel.app";
    private static final String HOME = "https://" + HOST + "/";
    private static final Pattern LOCAL = Pattern.compile(
            "/(index[.]html|orbit[.]svg|arena[.](html|css|js)|proofs/[A-Za-z0-9._-]+)");
    private static final Pattern SERVICES = Pattern.compile("/(rpc|market|friendbot|leaders|social|presence|api/(stellar|live|settle))");
    private FrameLayout root;
    private WebView web;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.night));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        startClient();
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private void startClient() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.night));
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreen != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreen = view;
                fullscreenCallback = callback;
                root.addView(view);
                if (Build.VERSION.SDK_INT >= 30) {
                    getWindow().getInsetsController().hide(WindowInsets.Type.systemBars());
                }
            }
            @Override public void onHideCustomView() { leaveFullscreen(); }
        });
        root.addView(web);
        web.loadUrl(HOME);
    }

    private void leaveFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().getInsetsController().show(WindowInsets.Type.systemBars());
        }
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        callback.onCustomViewHidden();
    }

    private static boolean fromSite(Uri uri) {
        return "https".equals(uri.getScheme()) && (HOST.equals(uri.getEncodedAuthority()) || ARENA.equals(uri.getEncodedAuthority()));
    }

    private static WebResourceResponse unavailable() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null,
                new ByteArrayInputStream(new byte[0]));
    }

    private static String type(String file) {
        if (file.endsWith(".html")) return "text/html";
        if (file.endsWith(".css")) return "text/css";
        if (file.endsWith(".js")) return "text/javascript";
        if (file.endsWith(".wasm")) return "application/wasm";
        if (file.endsWith(".json")) return "application/json";
        if (file.endsWith(".svg")) return "image/svg+xml";
        if (file.endsWith(".jpg")) return "image/jpeg";
        if (file.endsWith(".woff2")) return "font/woff2";
        if (file.endsWith(".woff")) return "font/woff";
        return "application/octet-stream";
    }

    private final class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame()) return true;
            if (fromSite(url)) {
                if ("/arena.html".equals(url.getEncodedPath())) {
                    if (ARENA.equals(url.getEncodedAuthority())) return false;
                    view.loadUrl(url.buildUpon().authority(ARENA).build().toString());
                    return true;
                }
                if ("/".equals(url.getEncodedPath())) {
                    if (HOST.equals(url.getEncodedAuthority())) return false;
                    view.loadUrl(HOME);
                    return true;
                }
            }
            // The video and explorer open outside the game's storage and navigation context.
            if ("https".equals(url.getScheme()) && (fromSite(url)
                    || "stellar.expert".equals(url.getEncodedAuthority()))) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "Install a browser to open this link.", Toast.LENGTH_LONG).show();
                }
            }
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getEncodedPath();
            if (path == null || !"https".equals(url.getScheme())) return unavailable();
            if (!fromSite(url)) {
                // The replay can verify recorded transactions against Stellar's public Testnet history.
                if (!request.isForMainFrame() && "horizon-testnet.stellar.org".equals(url.getEncodedAuthority())
                        && path.startsWith("/transactions/")) return null;
                return unavailable();
            }
            if (!request.isForMainFrame() && SERVICES.matcher(path).matches()) return null;
            if ("/".equals(path)) path = "/index.html";
            if (!"GET".equals(request.getMethod()) || !LOCAL.matcher(path).matches()) return unavailable();
            String mime = type(path);
            try {
                return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                        getAssets().open(path.substring(1)));
            } catch (IOException missing) {
                return unavailable();
            }
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == web) {
                disposeClient();
                if (!isFinishing() && !isDestroyed()) {
                    new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Reopen Orbit Royale?")
                        .setMessage("Android closed the game view. Reopening starts a new session.")
                        .setPositiveButton("Reopen", (dialog, id) -> startClient())
                        .setNegativeButton("Exit", (dialog, id) -> finish())
                        .setCancelable(false).show();
                }
            }
            return true;
        }
    }

    private void back() {
        if (fullscreen != null) {
            leaveFullscreen();
        } else if (web != null) {
            // Use the game's Close action so a pending transaction keeps its dialog.
            web.evaluateJavascript("(()=>{const b=document.querySelector('#pop[open] .close');"
                    + "if(!b)return false;b.click();return true})()", closed -> {
                if ("false".equals(closed)) {
                    if (web.canGoBack()) web.goBack();
                    else moveTaskToBack(true);
                }
            });
        }
    }

    @Override public void onBackPressed() { back(); }

    @Override protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    private void disposeClient() {
        leaveFullscreen();
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
    }

    @Override protected void onDestroy() {
        disposeClient();
        super.onDestroy();
    }
}
