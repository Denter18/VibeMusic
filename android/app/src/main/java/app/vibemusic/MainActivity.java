package app.vibemusic;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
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
