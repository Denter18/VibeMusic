package app.vibemusic;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Настоящая страница входа ВК. Забирает адрес, на который ВК перенаправляет после входа. */
public class VkLoginActivity extends Activity {
    private WebView web;
    private boolean done;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setTitle("Вход ВКонтакте: oauth.vk.com");
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Только веб-страницы: переходы в другие приложения игнорируем
                return finishIfDone(request.getUrl()) || !"https".equals(request.getUrl().getScheme());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap icon) {
                setTitle("Вход: " + Uri.parse(url).getHost());
                finishIfDone(Uri.parse(url));
            }
        });
        setContentView(web);
        web.loadUrl(getIntent().getStringExtra("url"));
    }

    private boolean finishIfDone(Uri url) {
        String host = url.getHost();
        if (!("oauth.vk.com".equals(host) || "oauth.vk.ru".equals(host)) || !"/blank.html".equals(url.getPath())) {
            return false;
        }
        if (!done) {
            done = true;
            setResult(RESULT_OK, new Intent().putExtra("result", url.toString()));
            finish();
        }
        return true;
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else finish();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
