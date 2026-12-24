package one.matrixai.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Check public release metadata only. Downloads and installation stay outside the app. */
final class Updates {
    static final long DAY = 24 * 60 * 60 * 1000L;
    static final long RETRY = 60 * 60 * 1000L;
    private static final String NUMBER = "(0|[1-9][0-9]{0,8})";

    static String installed(Context app) throws Exception {
        return app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName;
    }

    private static String repository(Context app) {
        int id = app.getResources().getIdentifier("release_repository", "string", app.getPackageName());
        return app.getString(id);
    }

    static String website(Context app) {
        int id = app.getResources().getIdentifier("release_site", "string", app.getPackageName());
        return app.getString(id);
    }

    private static SharedPreferences cache(Context app) {
        return app.getSharedPreferences("updates", Context.MODE_PRIVATE);
    }

    static boolean valid(String version) {
        return version.matches(NUMBER + "\\." + NUMBER + "\\." + NUMBER);
    }

    static boolean newer(String latest, String current) {
        if (!valid(latest) || !valid(current)) return false;
        String[] remote = latest.split("\\."), local = current.split("\\.");
        for (int i = 0; i < 3; ++i) {
            int delta = Integer.parseInt(remote[i]) - Integer.parseInt(local[i]);
            if (delta != 0) return delta > 0;
        }
        return false;
    }

    static String parse(JSONObject release, String name) throws JSONException {
        String tag = release.getString("tag_name");
        if (!Boolean.FALSE.equals(release.opt("draft")) || !Boolean.FALSE.equals(release.opt("prerelease"))
            || !tag.startsWith("v") || !valid(tag.substring(1))) throw new JSONException("Invalid release");
        String version = tag.substring(1);
        JSONArray assets = release.getJSONArray("assets");
        boolean apk = false, sums = false;
        for (int i = 0; i < assets.length(); ++i) {
            JSONObject item = assets.getJSONObject(i);
            if (!"uploaded".equals(item.optString("state")) || item.optLong("size") <= 0) continue;
            apk |= (name + "-" + version + ".apk").equals(item.optString("name"));
            sums |= "SHA256SUMS".equals(item.optString("name"));
        }
        if (!apk || !sums) throw new JSONException("Release files incomplete");
        return version;
    }

    interface Lookup {
        String load(boolean website) throws IOException, JSONException;
    }

    static final class Release {
        final String version;
        final boolean website;
        Release(String version, boolean website) {
            this.version = version;
            this.website = website;
        }
    }

    static Release lookup(Lookup source) throws IOException, JSONException {
        try {
            return new Release(source.load(false), false);
        } catch (IOException | JSONException unavailable) {
            return new Release(source.load(true), true);
        }
    }

    private static String fetch(URL url, String name) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection)url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(5000);
        connection.setReadTimeout(6000);
        connection.setRequestProperty("User-Agent", "Android-Release-Check");
        connection.setRequestProperty("Accept", "application/vnd.github+json");
        try {
            if (connection.getResponseCode() != 200) throw new IOException("Release unavailable");
            try (InputStream stream = connection.getInputStream()) {
                byte[] buffer = new byte[4096];
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    if (bytes.size() + count > 256 * 1024) throw new IOException("Response too large");
                    bytes.write(buffer, 0, count);
                }
                return parse(new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8)), name);
            }
        } finally {
            connection.disconnect();
        }
    }

    static boolean recent(long now, long then, long interval) {
        return then > 0 && now >= then && now - then < interval;
    }

    // The worker pool can receive both an activity resume and a page load.
    static synchronized JSONObject check(Context app, String name, boolean manual) throws Exception {
        SharedPreferences prefs = cache(app);
        String current = installed(app);
        String repo = repository(app);
        String site = website(app);
        String source = repo + ":" + site + ":" + name + ":" + current;
        boolean mirror = prefs.getBoolean("website", false);
        long now = System.currentTimeMillis();
        boolean failed = prefs.getBoolean("failed", false);
        String latest = prefs.getString("latest", "");
        if (manual || !source.equals(prefs.getString("source", ""))
            || !recent(now, prefs.getLong("checked", 0), failed ? RETRY : DAY)) {
            try {
                Release found = lookup(useSite -> fetch(new URL(useSite
                    ? site + "latest.json"
                    : "https://api.github.com/repos/" + repo + "/releases/latest"), name));
                latest = found.version;
                mirror = found.website;
                failed = false;
            } catch (IOException | JSONException e) {
                latest = "";
                failed = true;
                mirror = false;
            }
            prefs.edit().putBoolean("website", mirror).putString("source", source).putString("latest", latest)
                .putBoolean("failed", failed).putLong("checked", now).apply();
        }
        boolean available = newer(latest, current);
        boolean snoozed = latest.equals(prefs.getString("laterVersion", ""))
            && recent(now, prefs.getLong("laterAt", 0), DAY);
        return new JSONObject().put("website", mirror).put("latest", latest).put("failed", failed)
            .put("available", available).put("remind", available && !snoozed);
    }

    static void later(Context app, String version) {
        if (valid(version)) cache(app).edit().putString("laterVersion", version)
            .putLong("laterAt", System.currentTimeMillis()).apply();
    }

    static String page(Context app) {
        // Never accept an address from the bridge or release metadata.
        if (cache(app).getBoolean("website", false)) return website(app);
        String version = cache(app).getString("latest", "");
        return "https://github.com/" + repository(app) + "/releases/"
            + (valid(version) ? "tag/v" + version : "latest");
    }
}
