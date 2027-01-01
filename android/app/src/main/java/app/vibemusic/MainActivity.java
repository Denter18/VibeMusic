package app.vibemusic;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;

public class MainActivity extends Activity {
    // Порт постоянный: от адреса зависят сохранённые плейлисты и офлайн-кэш
    private static final int PORT = 38457;
    private static LocalServer server;
    private WebView web;
    private boolean serviceStarted;

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == 2 && result == RESULT_OK && data != null && web != null) {
            String url = org.json.JSONObject.quote(data.getStringExtra("result"));
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('vibe-vk-login',{detail:" + url + "}))", null);
        }
    }

    /** Вызывается из страницы приложения. */
    public class Bridge {
        @JavascriptInterface
        public void openVkLogin(String url) {
            if (url == null || !url.startsWith("https://oauth.vk.com/authorize?")) return;
            runOnUiThread(() -> startActivityForResult(
                    new Intent(MainActivity.this, VkLoginActivity.class).putExtra("url", url), 2));
        }

        @JavascriptInterface
        public void playbackChanged(boolean playing, String title, String artist) {
            runOnUiThread(() -> {
                // Запускаем службу только после первого воспроизведения
                if (!playing && !serviceStarted) return;
                Intent i = new Intent(MainActivity.this, PlaybackService.class)
                        .putExtra("playing", playing)
                        .putExtra("title", title)
                        .putExtra("artist", artist);
                try {
                    if (serviceStarted) startService(i);
                    else startForegroundService(i);
                    serviceStarted = true;
                } catch (RuntimeException ignored) {
                    // система не разрешила запуск из фона
                }
            });
        }
    }

    private void notifyPage(boolean background) {
        if (web != null) {
            web.evaluateJavascript("window.vibeInBackground=" + background
                    + ";window.dispatchEvent(new Event('vibe-visibility'))", null);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        notifyPage(false);
    }

    @Override
    protected void onStop() {
        notifyPage(true);
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        stopService(new Intent(this, PlaybackService.class));
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            if (server == null) {
                server = new LocalServer(PORT, path -> getApplicationContext().getAssets().open("web/" + path));
                server.start();
            }
        } catch (IOException e) {
            server = null;
            Toast.makeText(this, "Не удалось запустить приложение: порт занят", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "VibeAndroid");
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 1);
        }
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() || "127.0.0.1".equals(url.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (Exception ignored) {
                }
                return true;
            }
        });
        setContentView(web);
        web.setFitsSystemWindows(true);
        web.loadUrl("http://127.0.0.1:" + PORT + "/");
    }

    @Override
    public void onBackPressed() {
        // Сворачиваем, а не закрываем, чтобы музыка не обрывалась
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }
}
