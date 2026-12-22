package one.matrixai.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import java.net.URI;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Local heartbeat choices. Never use a custom endpoint for wallet, enrollment or model requests. */
final class HeartbeatNodes {
    static final String FIRST = "https://api-1.matrixai.one";
    static final String SECOND = "https://api-2.matrixai.one";
    static final String LAB = "http://127.0.0.1:18944";
    private final SharedPreferences prefs;
    private final boolean lab;

    HeartbeatNodes(Context app, boolean lab) {
        prefs = app.getSharedPreferences("ui", Context.MODE_PRIVATE);
        this.lab = lab;
    }

    static String origin(String input) throws Client.Warning {
        try {
            URI uri = new URI(input.trim());
            String host = uri.getHost();
            int port = uri.getPort();
            if ("https".equalsIgnoreCase(uri.getScheme()) && host != null && host.length() <= 253
                    && host.matches("(?i)[a-z0-9.-]+[.][a-z]{2,63}") && !host.toLowerCase(Locale.ROOT).endsWith(".localhost")
                    && uri.getRawUserInfo() == null && uri.getRawQuery() == null && uri.getRawFragment() == null
                    && uri.getRawPath().matches("/?") && (port == -1 || port > 0 && port <= 65535)) {
                return "https://" + host.toLowerCase(Locale.ROOT) + (port == -1 || port == 443 ? "" : ":" + port);
            }
        } catch (java.net.URISyntaxException ignored) {}
        throw new Client.Warning("请填写完整的 HTTPS 节点域名，不含路径或参数");
    }

    private JSONObject saved() throws Exception {
        if (lab) return new JSONObject().put("selected", LAB);
        String value = prefs.getString("heartbeatNodes", "");
        return value.isEmpty() ? new JSONObject().put("selected", FIRST) : new JSONObject(value);
    }

    private String selected(JSONObject config) throws Exception {
        if (lab) return LAB;
        String url = config.getString("selected");
        if (FIRST.equals(url) || SECOND.equals(url)) return url;
        if (url.equals(config.optString("custom"))) return origin(url);
        throw new Client.Warning("请选择已保存的心跳节点");
    }

    String selected() throws Exception { return selected(saved()); }

    JSONObject list() throws Exception {
        JSONObject config = saved();
        JSONArray presets = lab ? new JSONArray().put(LAB) : new JSONArray().put(FIRST).put(SECOND);
        return config.put("selected", selected(config)).put("presets", presets).put("lab", lab);
    }

    JSONObject change(String action, String url) throws Exception {
        if (lab) throw new Client.Warning("此操作未开放");
        JSONObject config = saved();
        switch (action) {
        case "use":
            config.put("selected", url);
            break;
        case "custom":
            String custom = origin(url);
            if (FIRST.equals(custom) || SECOND.equals(custom)) throw new Client.Warning("该地址已在内置节点中");
            config.put("custom", custom).put("selected", custom);
            break;
        case "remove":
            if (config.has("custom") && selected(config).equals(config.getString("custom")))
                config.put("selected", FIRST);
            config.remove("custom");
            break;
        default: throw new Client.Warning("此操作未开放");
        }
        selected(config);
        if (!prefs.edit().putString("heartbeatNodes", config.toString()).commit())
            throw new Client.Warning("无法保存节点设置，请重试");
        return list();
    }
}
