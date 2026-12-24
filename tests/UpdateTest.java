package one.matrixai.mobile;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class UpdateTest {
    private static JSONObject fixture() throws Exception {
        return new JSONObject().put("tag_name", "v1.10.0").put("draft", false).put("prerelease", false)
            .put("assets", new JSONArray()
                .put(new JSONObject().put("name", "example-1.10.0.apk").put("state", "uploaded").put("size", 100))
                .put(new JSONObject().put("name", "SHA256SUMS").put("state", "uploaded").put("size", 10)));
    }
    private static void reject(JSONObject data) throws Exception {
        try { Updates.parse(data, "example"); }
        catch (JSONException expected) { return; }
        throw new AssertionError(data);
    }
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }
    public static void main(String[] args) throws Exception {
        check(Updates.parse(fixture(), "example").equals("1.10.0"));
        Updates.Release normal=Updates.lookup(site -> {
            check(!site);
            return "1.10.0";
        });
        check(!normal.website && normal.version.equals("1.10.0"));
        JSONObject fallback=fixture();
        for(boolean timeout:new boolean[]{true,false}){
            Updates.Release mirror=Updates.lookup(site -> {
                if(site)return Updates.parse(fallback,"example");
                if(timeout)throw new java.io.IOException("offline");
                return Updates.parse(new JSONObject(),"example");
            });
            check(mirror.website && mirror.version.equals("1.10.0"));
        }
        try {
            Updates.lookup(site -> Updates.parse(new JSONObject(),"example"));
            throw new AssertionError("Invalid metadata accepted");
        } catch(JSONException expected) {}
        check(Updates.newer("1.10.0","1.9.99"));
        check(Updates.newer("2.0.0","1.99.99"));
        check(Updates.newer("0.0.1","0.0.0"));
        check(!Updates.newer("1.0.0","1.0.0"));
        check(!Updates.newer("1.9.1","1.10.0"));
        check(!Updates.newer("1.0.0","bad"));
        for (String tag : new String[]{"", "1.10.0", "v1.10", "v1.10.0-rc", "v1.10.0/../", "v01.10.0", "v1000000000.0.0"}) {
            reject(fixture().put("tag_name", tag));
        }
        reject(fixture().put("prerelease", true));
        reject(fixture().put("draft", true));
        for (int i : new int[]{0,1}) {
            JSONObject sample = fixture();
            sample.getJSONArray("assets").getJSONObject(i).put("size", 0);
            reject(sample);
            sample = fixture();
            sample.getJSONArray("assets").getJSONObject(i).put("state", "new");
            reject(sample);
            sample = fixture();
            sample.getJSONArray("assets").getJSONObject(i).put("name", "unknown.apk");
            reject(sample);
        }
        check(Updates.recent(Updates.DAY, 1, Updates.DAY));
        check(!Updates.recent(Updates.DAY + 1, 1, Updates.DAY));
        check(!Updates.recent(Updates.RETRY + 1, 1, Updates.RETRY));
        check(!Updates.recent(1, 2, Updates.DAY));
        check(!Updates.recent(1, 0, Updates.DAY));
        System.out.println("Release files, version ordering and check intervals passed");
    }
}
