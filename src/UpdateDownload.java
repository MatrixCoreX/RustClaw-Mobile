package one.matrixai.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.*;
import android.net.*;
import java.io.*;
import java.net.*;
import java.util.Arrays;
import java.util.concurrent.*;
import org.json.JSONObject;

final class UpdateDownload {
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static String digest = "", phase = "idle";
    private static volatile long done;
    private static volatile int generation;
    private static boolean automatic;
    private static long failedAt;

    static File file(Context app, String sha) {
        if (!sha.matches("[0-9a-f]{64}")) throw new IllegalArgumentException();
        return new File(new File(app.getCacheDir(), "updates"), sha + ".apk");
    }

    private static boolean wifi(ConnectivityManager service, Network network) {
        NetworkCapabilities caps = network == null ? null : service.getNetworkCapabilities(network);
        return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
            && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
    }

    static synchronized JSONObject status(Context ctx, String product, String action, JSONObject input) throws Exception {
        Context app = ctx.getApplicationContext();
        SharedPreferences prefs = Updates.cache(app);
        boolean manual = "downloadUpdate".equals(action);
        boolean setting = "updateSetting".equals(action);
        if (setting) {
            String key = input.getString("key");
            if (!key.matches("autoCheck|autoDownload|wifiOnly")) throw new IllegalArgumentException();
            prefs.edit().putBoolean(key, input.getBoolean("enabled")).apply();
        }
        JSONObject result = Updates.describe(app);
        String version = result.getString("latest");
        String sha = result.getBoolean("available") ? prefs.getString("digest", "") : "";
        if (manual && (sha.isEmpty() || !version.equals(input.getString("version")))) throw new IllegalStateException();
        if (!sha.equals(digest) || (setting && automatic && phase.equals("downloading"))) {
            ++generation;
            digest = sha;
            phase = "idle";
            failedAt = done = 0;
        }
        File dir = new File(app.getCacheDir(), "updates");
        if ("check".equals(action)) {
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) {
                if (!sha.isEmpty() && f.getName().equals(sha + ".apk")) continue;
                if (f.getName().endsWith(".part") && phase.equals("downloading")) continue;
                f.delete();
            }
        }
        if (sha.isEmpty()) return result;
        Updates.Asset asset = new Updates.Asset(version, result.getLong("size"), sha);
        File apk = file(app, sha);
        ConnectivityManager service = app.getSystemService(ConnectivityManager.class);
        Network network = service.getActiveNetwork();
        boolean safe = wifi(service, network);
        boolean auto = result.getBoolean("autoDownload");
        if (phase.equals("ready") && !apk.isFile()) phase = "idle";
        if (!phase.equals("downloading") && !phase.equals("verifying") && !phase.equals("ready")) {
            boolean cached = apk.isFile();
            if (manual && !cached && !safe && !input.optBoolean("allowData")) {
                result.put("confirmData", true);
            } else if (cached || manual || (auto && !result.getBoolean("failed")
                    && !Updates.recent(System.currentTimeMillis(), failedAt, Updates.RETRY))) {
                boolean requireWifi = manual ? !input.optBoolean("allowData") : result.getBoolean("wifiOnly");
                if (!cached && (network == null || (requireWifi && !safe))) {
                    phase = "waiting";
                } else {
                    automatic = !manual;
                    done = 0;
                    int job = ++generation;
                    phase = cached ? "verifying" : "downloading";
                    boolean site = result.getBoolean("website");
                    worker.execute(() -> run(app, product, asset, job, network, requireWifi, site, cached));
                }
            } else if (phase.equals("waiting")) phase = "idle";
        }
        return result.put("phase", phase).put("done", done).put("wifi", safe)
            .put("needsPermission", phase.equals("ready") && !app.getPackageManager().canRequestPackageInstalls());
    }

    private static void run(Context app, String product, Updates.Asset asset, int job, Network network,
                            boolean requireWifi, boolean site, boolean cached) {
        File apk = file(app, asset.digest);
        File part = new File(apk.getParentFile(), job + ".part");
        ConnectivityManager service = app.getSystemService(ConnectivityManager.class);
        try {
            if (!cached) {
                apk.getParentFile().mkdirs();
                if (apk.getParentFile().getUsableSpace() < asset.size + 8388608) {
                    finish(job, "space");
                    return;
                }
                String path = product + "-" + asset.version + ".apk";
                URL github = new URL("https://github.com/" + Updates.repository(app) + "/releases/download/v" + asset.version + "/" + path);
                URL mirror = new URL(new URL(Updates.website(app)), "/downloads/" + product + "/android/" + asset.version + "/" + path);
                for (int attempt = 0; attempt < 2; ++attempt) {
                    if (job != generation) return;
                    if (requireWifi && !wifi(service, network)) { finish(job, "waiting"); return; }
                    boolean useSite = attempt == 0 ? site : !site;
                    try {
                        fetch(network, useSite ? mirror : github, !useSite, asset, part, job, requireWifi, service);
                        break;
                    } catch (IOException e) {
                        if (attempt == 1) throw e;
                    }
                }
            }
            synchronized (UpdateDownload.class) {
                if (job != generation) return;
                phase = "verifying";
                if (!cached && !part.renameTo(apk)) throw new IOException();
            }
            verify(app, asset, cached);
            synchronized (UpdateDownload.class) {
                if (job != generation) return;
                Updates.cache(app).edit().putString("verifiedVersion", asset.version)
                    .putString("verifiedDigest", asset.digest).apply();
                finish(job, "ready");
            }
        } catch (Exception ex) {
            synchronized (UpdateDownload.class) {
                if (job != generation) return;
                apk.delete();
                finish(job, requireWifi && !wifi(service, network) ? "waiting" : "failed");
            }
        } finally { part.delete(); }
    }

    private static synchronized void finish(int job, String next) {
        if (job != generation) return;
        phase = next;
        failedAt = next.equals("failed") || next.equals("space") ? System.currentTimeMillis() : 0;
    }

    private static void fetch(Network network, URL url, boolean redirect, Updates.Asset asset,
                              File part, int job, boolean requireWifi, ConnectivityManager service) throws Exception {
        HttpURLConnection c = (HttpURLConnection)network.openConnection(url);
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(25000);
            c.setRequestProperty("Accept-Encoding", "identity");
            int status = c.getResponseCode();
            if (redirect && (status == 302 || status == 307)) {
                URL target = new URL(url, c.getHeaderField("Location"));
                if (!UpdateTransfer.trustedRedirect(target)) throw new IOException();
                fetch(network, target, false, asset, part, job, requireWifi, service);
                return;
            }
            String encoding = c.getContentEncoding();
            if (status != 200 || (encoding != null && !"identity".equalsIgnoreCase(encoding))
                    || c.getHeaderField("Content-Range") != null
                    || (c.getContentLengthLong() >= 0 && c.getContentLengthLong() != asset.size))
                throw new IOException();
            try (InputStream stream = c.getInputStream(); FileOutputStream output = new FileOutputStream(part)) {
                UpdateTransfer.copy(stream, output, asset, n -> {
                    if (job != generation || (requireWifi && (n >> 18) != (done >> 18) && !wifi(service, network)))
                        throw new CancellationException();
                    done = n;
                });
                output.getFD().sync();
            }
        } finally { c.disconnect(); }
    }

    private static void verify(Context app, Updates.Asset asset, boolean rehash) throws Exception {
        File apk = file(app, asset.digest);
        if (rehash) try (FileInputStream in = new FileInputStream(apk)) {
            UpdateTransfer.copy(in, null, asset, n -> {});
        }
        PackageManager pm = app.getPackageManager();
        PackageInfo current = pm.getPackageInfo(app.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
        PackageInfo next = pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNING_CERTIFICATES);
        if (next == null || !app.getPackageName().equals(next.packageName) || !asset.version.equals(next.versionName)
            || !Updates.newer(next.versionName, current.versionName) || next.getLongVersionCode() <= current.getLongVersionCode()
            || next.signingInfo == null || current.signingInfo == null
            || current.signingInfo.getApkContentsSigners().length == 0
            || !Arrays.equals(current.signingInfo.getApkContentsSigners(), next.signingInfo.getApkContentsSigners()))
            throw new SecurityException();
    }

    static synchronized String verified(Context app, String version) throws Exception {
        SharedPreferences prefs = Updates.cache(app);
        if (!phase.equals("ready") || !version.equals(prefs.getString("latest", ""))
                || !digest.equals(prefs.getString("digest", ""))) throw new SecurityException();
        try {
            verify(app, new Updates.Asset(version, prefs.getLong("bytes", 0), digest), true);
            return digest;
        } catch (Exception e) {
            file(app, digest).delete();
            finish(generation, "failed");
            throw e;
        }
    }
}
