package one.matrixai.mobile;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class UpdateTest {
    private static JSONObject fixture() throws Exception {
        return new JSONObject().put("tag_name", "v1.10.0").put("draft", false).put("prerelease", false)
            .put("assets", new JSONArray()
                .put(new JSONObject().put("name", "example-1.10.0.apk").put("state", "uploaded").put("size", 100).put("digest","sha256:"+"1".repeat(64)))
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
        check(Updates.parse(fixture(), "example").version.equals("1.10.0"));
        JSONObject fixtureData = fixture();
        byte[] raw = fixtureData.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
        Updates.Asset decoded = Updates.decode(raw, "example");
        check(decoded.size == 100 && decoded.digest.equals("1".repeat(64)));
        for (byte suffix : new byte[]{0, 123, (byte)0xff}) {
            byte[] malformed = java.util.Arrays.copyOf(raw, raw.length + 1);
            malformed[raw.length] = suffix;
            try {
                Updates.decode(malformed, "example");
                throw new AssertionError("Invalid document accepted");
            } catch (java.io.IOException | JSONException expected) {}
        }
        for (int idx : new int[]{0, 1}) {
            JSONObject duplicate = fixture();
            duplicate.getJSONArray("assets").put(fixture().getJSONArray("assets").getJSONObject(idx));
            reject(duplicate);
            for (Object size : new Object[]{-1, "100", true, 1.5, Long.MAX_VALUE}) {
                JSONObject wrong = fixture();
                wrong.getJSONArray("assets").getJSONObject(idx).put("size", size);
                reject(wrong);
            }
        }
        check(Updates.accept(decoded, "1.9.0", "") == decoded);
        check(Updates.accept(decoded, "1.10.0", decoded.digest) == decoded);
        for (String conflict : new String[]{"1.10.0", "2.0.0"}) {
            try {
                Updates.accept(decoded, conflict, "2".repeat(64));
                throw new AssertionError("Conflicting release accepted");
            } catch (JSONException expected) {}
        }
        check(Updates.lookup(site -> Updates.accept(decoded, "1.10.0",
            site ? decoded.digest : "2".repeat(64))).website);
        Updates.Release normal=Updates.lookup(site -> {
            check(!site);
            return Updates.parse(fixtureData, "example");
        });
        check(!normal.website && normal.asset.version.equals("1.10.0"));
        JSONObject fallback=fixture();
        for(boolean timeout:new boolean[]{true,false}){
            Updates.Release mirror=Updates.lookup(site -> {
                if(site)return Updates.parse(fallback,"example");
                if(timeout)throw new java.io.IOException("offline");
                return Updates.parse(new JSONObject(),"example");
            });
            check(mirror.website && mirror.asset.version.equals("1.10.0"));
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
        for (String invalid : new String[]{"", "sha256:123", "md5:"+"0".repeat(64)}) {
            JSONObject bad = fixture();
            bad.getJSONArray("assets").getJSONObject(0).put("digest",invalid);
            reject(bad);
        }
        check(UpdateTransfer.trustedRedirect(new java.net.URL("https://release-assets.githubusercontent.com/a")));
        for (String bad : new String[]{"http://release-assets.githubusercontent.com/", "https://objects.githubusercontent.com.example.org/",
                "https://someone@objects.githubusercontent.com/", "https://example.org/"})
            check(!UpdateTransfer.trustedRedirect(new java.net.URL(bad)));
        Updates.Asset expected = new Updates.Asset("1.10.0",3,"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        UpdateTransfer.copy(new java.io.ByteArrayInputStream("abc".getBytes()), out, expected, n -> check(n==3));
        check(out.toString().equals("abc"));
        for (String bad : new String[]{"ab", "abcd", "xyz"}) {
            try {
                UpdateTransfer.copy(new java.io.ByteArrayInputStream(bad.getBytes()), null, expected, n -> {});
                throw new AssertionError("Invalid bytes accepted");
            } catch (java.io.IOException ok) {}
        }
        System.out.println("Release files, version ordering and check intervals passed");
    }
}
