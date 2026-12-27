package one.matrixai.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import org.json.JSONObject;

// Resolve night mode once for the WebView and the Android system bars.
final class Appearance {
    final String palette, mode;
    final boolean dark;

    Appearance(Context context) {
        SharedPreferences ui = context.getSharedPreferences("ui", 0);
        palette = ui.getString("palette", "console");
        mode = ui.getString("mode", "dark");
        int night = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        dark = "dark".equals(mode) || ("system".equals(mode) && night == Configuration.UI_MODE_NIGHT_YES);
    }

    static boolean save(Context context, String palette, String mode) {
        if (!"console".equals(palette) && !"classic".equals(palette)) return false;
        if (!"system".equals(mode) && !"light".equals(mode) && !"dark".equals(mode)) return false;
        context.getSharedPreferences("ui", 0).edit()
            .putString("palette", palette).putString("mode", mode).apply();
        return true;
    }

    String json(boolean compatibilityDisplay) throws org.json.JSONException {
        return new JSONObject().put("palette", palette).put("mode", mode).put("dark", dark).put("simpleDisplay",compatibilityDisplay).toString();
    }

    @SuppressWarnings("deprecation")
    void apply(Window window, View web) {
        int color = "classic".equals(palette) ? (dark ? 0xff121519 : 0xfff5f6f8)
                                             : (dark ? 0xff12161f : 0xfff2f2f7);
        window.setBackgroundDrawable(new ColorDrawable(color));
        web.setBackgroundColor(color);
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 30 && window.getInsetsController() != null) {
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                     | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            window.getInsetsController().setSystemBarsAppearance(dark ? 0 : mask, mask);
        } else {
            View decor = window.getDecorView();
            int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            int flags = decor.getSystemUiVisibility();
            decor.setSystemUiVisibility(dark ? flags & ~mask : flags | mask);
        }
    }
}
