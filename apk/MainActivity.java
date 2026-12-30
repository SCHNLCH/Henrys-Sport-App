package de.henry.ergebnisse;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.Locale;

/** Immer im Vollbild: ohne Statuszeile und Navigationsleiste, auch neben der Kamera. Wischen vom Rand blendet beides kurz ein. */
public class MainActivity extends BridgeActivity {

    /** Bis zu dieser Schriftgröße (in Prozent) ist die Anzeige geprüft. Grössere Systemschrift würde Knöpfe sprengen. */
    private static final int MAX_TEXT_ZOOM = 130;

    private Insets cutout = Insets.NONE;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        WebSettings settings = getBridge().getWebView().getSettings();
        settings.setTextZoom(Math.min(settings.getTextZoom(), MAX_TEXT_ZOOM));
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) {
                sendInsets();
            }
        });
        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
            // Die Tastatur darf das Eingabefeld nicht verdecken
            Insets keyboard = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(0, 0, 0, keyboard.bottom);
            // Auch sichtbare Leisten zählen, falls ein Gerät sie nicht ausblenden lässt
            cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.systemBars());
            sendInsets();
            return insets;
        });
        hideBars();
    }

    /** Platz für Kamera und Leisten an die Seite geben: Ältere WebViews melden ihn falsch oder gar nicht. */
    private void sendInsets() {
        if (getBridge() == null) return;
        float d = getResources().getDisplayMetrics().density;
        String js = String.format(
            Locale.US,
            "(function(s){s.setProperty('--safe-area-inset-top','%.1fpx');s.setProperty('--safe-area-inset-right','%.1fpx');" +
            "s.setProperty('--safe-area-inset-bottom','%.1fpx');s.setProperty('--safe-area-inset-left','%.1fpx');" +
            "window.dispatchEvent(new Event('resize'))})(document.documentElement.style)",
            cutout.top / d, cutout.right / d, cutout.bottom / d, cutout.left / d
        );
        getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    private void hideBars() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
