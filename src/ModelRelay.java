package one.matrixai.mobile;

import android.content.Context;
import org.json.JSONObject;
import org.json.JSONArray;

/** A device credential never travels through the WebView or a configurable endpoint. */
final class ModelRelay {
    private static final String BASE = "https://llm.matrixai.one/v1";
    private static final Object ENROLLMENT = new Object();
    private static final String TOKEN = "relayToken";
    private final Context app;
    private final Vault vault;
    private final Client client;

    ModelRelay(Context app, Vault vault, Client client) {
        this.app=app;
        this.vault=vault;
        this.client=client;
    }

    boolean enabled() throws Exception { return "1".equals(vault.read("relayEnabled")); }
    void disable() throws Exception { vault.write("relayEnabled","0"); }

    private static Client.Warning invalid() { return new Client.Warning("设备授权校验失败，请重试"); }

    private JSONObject enrollStep(String step, JSONObject body) throws Exception {
        JSONObject reply=client.relayFetch(BASE+"/device-key/"+step,body,null);
        if(!reply.optBoolean("ok")) throw invalid();
        return reply.getJSONObject("data");
    }

    private String credential(String previous) throws Exception {
        synchronized(ENROLLMENT) {
            String saved=vault.read(TOKEN);
            if(!saved.isEmpty() && !saved.equals(previous)) return saved;

            // Creating the local signing identity does not join NNI or start heartbeat.
            Identity chip=new Identity(app);
            String pub=chip.pub;
            JSONObject challenge=enrollStep("request",new JSONObject().put("device_pubkey",pub)
                .put("auto_configure",true));
            String id=challenge.getString("challenge_id");
            long expiry=challenge.getLong("expires_at_epoch");
            long now=System.currentTimeMillis()/1000;
            String expected="relay-device-enrollment-v1\n"+id+"\n"+pub+"\n"+expiry;
            if(challenge.getInt("schema_version")!=1 || !pub.equals(challenge.getString("device_pubkey"))
                || !id.matches("[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}")
                || expiry<=now || expiry>now+360 || !expected.equals(challenge.getString("challenge"))) throw invalid();
            if(!pub.equals(Identity.existingPublicKey()))throw invalid();
            JSONObject response=new JSONObject().put("device_pubkey",pub)
                .put("challenge_id",id).put("signature",chip.sign(expected));
            PhoneProof.attach(app,"llm",pub,challenge,response);
            JSONObject result=enrollStep("verify",response);
            String token=result.getString("token");
            if(!pub.equals(result.getString("device_pubkey")) || !token.matches("lrk_[0-9a-f]{32}_[A-Za-z0-9_-]{43}")
                || !token.substring(4,36).equals(result.getString("key_id"))) throw invalid();
            vault.write(TOKEN,token);
            return token;
        }
    }

    private JSONObject authorized(String path, JSONObject body) throws Exception {
        String token=credential(null);
        try {
            return client.relayFetch(BASE+path,body,token);
        } catch (Client.RelayUnauthorized expired) {
            // Only a definitive authentication rejection permits one fresh enrollment.
            try {return client.relayFetch(BASE+path,body,credential(token));}
            catch (Client.RelayUnauthorized denied) {throw invalid();}
        }
    }

    JSONObject quota(boolean activate) throws Exception {
        if(!activate && !enabled()) throw new Client.Warning("请先启用本机额度");
        JSONObject usage=authorized("/quota",null).getJSONObject("usage");
        long limit=usage.getLong("daily_request_limit"), remaining=usage.getLong("remaining_requests");
        if(!Identity.existingPublicKey().equals(usage.getString("device_pubkey"))
            || limit<1 || remaining<0 || remaining>limit) throw invalid();
        JSONObject summary=new JSONObject().put("daily",limit).put("remaining",remaining)
            .put("reset",usage.getLong("reset_at_epoch"));
        if(activate)vault.write("relayEnabled","1");
        return summary;
    }

    JSONObject chat(JSONArray messages) throws Exception {
        return authorized("/chat/completions",new JSONObject().put("model","default")
            .put("messages",messages).put("stream",false));
    }
}
