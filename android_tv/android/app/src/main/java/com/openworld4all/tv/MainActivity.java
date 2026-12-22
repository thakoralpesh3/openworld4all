package com.openworld4all.tv;

import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private FrameLayout fullscreenContainer;
    private int originalSystemUiVisibility;

    private boolean isExternalDownloadUrl(String url) {
        if (url == null) return false;
        String lower = url.trim().toLowerCase();
        return lower.endsWith(".apk")
            || lower.contains(".apk?")
            || lower.contains("github.com/thakoralpesh3/openworld4all/raw/")
            || lower.contains("raw.githubusercontent.com/thakoralpesh3/openworld4all/");
    }

    private void openExternalUrl(String url) {
        if (url == null) return;
        String trimmed = url.trim();
        if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) return;
        runOnUiThread(() -> {
            try {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                viewIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                PackageManager pm = getPackageManager();
                Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com"));
                probe.addCategory(Intent.CATEGORY_BROWSABLE);
                String myPkg = getPackageName();
                String browserPkg = null;

                ResolveInfo def = pm.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY);
                if (def != null && def.activityInfo != null && !myPkg.equals(def.activityInfo.packageName) && !"android".equals(def.activityInfo.packageName)) {
                    browserPkg = def.activityInfo.packageName;
                } else {
                    List<ResolveInfo> browsers = pm.queryIntentActivities(probe, 0);
                    for (ResolveInfo ri : browsers) {
                        if (ri.activityInfo != null && !myPkg.equals(ri.activityInfo.packageName)) {
                            browserPkg = ri.activityInfo.packageName;
                            break;
                        }
                    }
                }

                if (browserPkg != null) {
                    viewIntent.setPackage(browserPkg);
                    startActivity(viewIntent);
                } else {
                    Intent chooser = Intent.createChooser(viewIntent, "Open in browser");
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(chooser);
                }
            } catch (Exception e) {
                Toast.makeText(MainActivity.this, "No external browser found to open link", Toast.LENGTH_LONG).show();
            }
        });
    }

    public class NativeExternalBridge {
        @JavascriptInterface
        public void openExternal(String url) {
            openExternalUrl(url);
        }

        @JavascriptInterface
        public void reloadApp() {
            runOnUiThread(() -> {
                WebView wv = getBridge().getWebView();
                if (wv != null) {
                    wv.stopLoading();
                    wv.clearCache(false);
                    wv.reload();
                }
            });
        }

        @JavascriptInterface
        public String getAppPlatform() {
            return "android-tv";
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(() -> finishAffinity());
        }
    }

    private void applyDarkSystemBars() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        getWindow().setStatusBarColor(Color.parseColor("#050505"));
        getWindow().setNavigationBarColor(Color.parseColor("#050505"));
        WindowInsetsControllerCompat insets = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (insets != null) {
            insets.setAppearanceLightStatusBars(false);
            insets.setAppearanceLightNavigationBars(false);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyDarkSystemBars();
        WebView wv = getBridge().getWebView();
        if (wv != null) {
            wv.setBackgroundColor(Color.parseColor("#050505"));
            WebSettings ws = wv.getSettings();
            ws.setMediaPlaybackRequiresUserGesture(false);
            ws.setDomStorageEnabled(true);
            ws.setDatabaseEnabled(true);
            ws.setJavaScriptEnabled(true);
            ws.setSupportMultipleWindows(false);
            ws.setJavaScriptCanOpenWindowsAutomatically(false);
            wv.setVerticalScrollBarEnabled(true);
            wv.setHorizontalScrollBarEnabled(false);
            wv.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);
            wv.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
            wv.setNestedScrollingEnabled(true);
            wv.setFocusable(true);
            wv.setFocusableInTouchMode(true);
            wv.requestFocus();
            wv.addJavascriptInterface(new NativeExternalBridge(), "AndroidNative");
            wv.setDownloadListener(new DownloadListener() {
                @Override
                public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                    openExternalUrl(url);
                }
            });
            wv.setWebViewClient(new BridgeWebViewClient(getBridge()) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    String url = request != null && request.getUrl() != null ? request.getUrl().toString() : null;
                    if (url != null && isExternalDownloadUrl(url)) {
                        openExternalUrl(url);
                        return true;
                    }
                    return super.shouldOverrideUrlLoading(view, request);
                }
            });

            wv.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (customView != null) {
                        onHideCustomView();
                    }
                    customView = view;
                    customViewCallback = callback;
                    ViewGroup decor = (ViewGroup) getWindow().getDecorView();
                    originalSystemUiVisibility = decor.getSystemUiVisibility();

                    fullscreenContainer = new FrameLayout(MainActivity.this);
                    fullscreenContainer.setBackgroundColor(Color.BLACK);
                    fullscreenContainer.setFocusable(true);
                    fullscreenContainer.setFocusableInTouchMode(true);
                    fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    ));
                    decor.addView(fullscreenContainer, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    ));
                    decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    );
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    fullscreenContainer.requestFocus();
                }

                @Override
                public void onHideCustomView() {
                    if (customView == null) return;
                    ViewGroup decor = (ViewGroup) getWindow().getDecorView();
                    if (fullscreenContainer != null) {
                        decor.removeView(fullscreenContainer);
                        fullscreenContainer = null;
                    }
                    decor.setSystemUiVisibility(originalSystemUiVisibility);
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    if (customViewCallback != null) {
                        customViewCallback.onCustomViewHidden();
                        customViewCallback = null;
                    }
                    customView = null;
                    WebView webView = getBridge().getWebView();
                    if (webView != null) webView.requestFocus();
                }
            });
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applyDarkSystemBars();
        WebView wv = getBridge().getWebView();
        if (wv != null && customView == null) {
            wv.requestFocus();
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && customView == null) {
            applyDarkSystemBars();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
            if (customView != null) {
                WebView wv = getBridge().getWebView();
                if (wv != null && wv.getWebChromeClient() != null) {
                    wv.getWebChromeClient().onHideCustomView();
                }
                return true;
            }
            WebView wv = getBridge().getWebView();
            if (wv != null) {
                wv.evaluateJavascript("(function(){ return window.__capHandleBack ? window.__capHandleBack() : 'EXIT'; })();", val -> {
                    if (val == null || val.contains("EXIT")) {
                        runOnUiThread(() -> finish());
                    }
                });
                return true;
            }
        }
        if (event.getAction() == KeyEvent.ACTION_DOWN && (
                code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE ||
                code == KeyEvent.KEYCODE_MEDIA_PLAY ||
                code == KeyEvent.KEYCODE_MEDIA_PAUSE ||
                code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ||
                code == KeyEvent.KEYCODE_MEDIA_REWIND)) {
            WebView wv = getBridge().getWebView();
            if (wv != null) {
                wv.evaluateJavascript("window.__capMediaKey && window.__capMediaKey(" + code + ");", null);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }
}
