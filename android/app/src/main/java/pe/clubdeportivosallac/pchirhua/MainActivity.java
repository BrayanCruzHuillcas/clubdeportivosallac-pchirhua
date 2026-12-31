package pe.clubdeportivosallac.pchirhua;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsIntent;

/**
 * Opens the official HTTPS portal with the installed browser's existing secure session.
 * No embedded WebView, no intercepted credentials, and no local treasury database.
 */
public final class MainActivity extends Activity {
    private static final String TAG = "SallacLauncher";
    private static final Uri PORTAL = Uri.parse("https://clubdeportivosallac-pchirhua.nl0.net/");
    private static final int BRAND = Color.rgb(5, 46, 85);
    private TextView status;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.WHITE);
        int padding = dp(24);
        layout.setPadding(padding, padding, padding, padding);
        layout.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(padding + insets.getSystemWindowInsetLeft(),
                    padding + insets.getSystemWindowInsetTop(),
                    padding + insets.getSystemWindowInsetRight(),
                    padding + insets.getSystemWindowInsetBottom());
            return insets;
        });
        ImageView crest = new ImageView(this);
        crest.setImageResource(R.mipmap.ic_launcher);
        crest.setContentDescription("Escudo del club");
        layout.addView(crest, new LinearLayout.LayoutParams(dp(112), dp(112)));
        TextView title = new TextView(this);
        title.setText("Club Deportivo Sallac");
        title.setTextSize(23);
        title.setTextColor(BRAND);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);
        status = new TextView(this);
        status.setText("Tesorería deportiva · Conexión segura");
        status.setTextSize(16);
        status.setTextColor(Color.DKGRAY);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(12), 0, dp(20));
        layout.addView(status);
        Button open = new Button(this);
        open.setText("Abrir sistema");
        open.setOnClickListener(v -> openPortal(true));
        layout.addView(open, new LinearLayout.LayoutParams(-1, -2));
        Button browser = new Button(this);
        browser.setText("Abrir en navegador");
        browser.setOnClickListener(v -> openPortal(false));
        layout.addView(browser, new LinearLayout.LayoutParams(-1, -2));
        setContentView(layout);
        // Launch once at initial entry, not at every resume from browser/authentication.
        if (savedInstanceState == null) layout.post(() -> openPortal(true));
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private void openPortal(boolean useCustomTab) {
        if (isFinishing() || isDestroyed()) return;
        if (useCustomTab) {
            try {
                CustomTabColorSchemeParams colors = new CustomTabColorSchemeParams.Builder()
                        .setToolbarColor(BRAND).build();
                new CustomTabsIntent.Builder()
                        .setDefaultColorSchemeParams(colors)
                        .setShowTitle(true)
                        .build()
                        .launchUrl(this, PORTAL);
                status.setText("Portal abierto. Vuelve aquí si necesitas abrirlo en otro navegador.");
                Log.i(TAG, "Portal opened with Custom Tabs");
                return;
            } catch (RuntimeException ex) {
                // Older/vendor devices can reject a specialized browser intent; never crash.
                Log.w(TAG, "Custom Tabs unavailable; opening standard browser", ex);
            }
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, PORTAL);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(intent);
            status.setText("Portal abierto en el navegador.");
            Log.i(TAG, "Portal opened with standard browser");
        } catch (RuntimeException ex) {
            Log.w(TAG, "No compatible browser available", ex);
            status.setText("No se pudo abrir el portal. Instala o actualiza tu navegador (Chrome, Firefox u otro) y vuelve a intentarlo.");
        }
    }
}
