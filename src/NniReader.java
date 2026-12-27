package one.matrixai.mobile;

import android.content.Context;
import java.io.IOException;
import org.json.JSONObject;

/** The chat can request typed observations, never choose a signer, challenge or URL. */
final class NniReader {
    static final String INVALID = "未能核实本次查询，请重新查询";
    private final Client client;
    private final Context app;
    private final Vault vault;

    NniReader(Client client, Context app, Vault vault) {
        this.client = client;
        this.app = app;
        this.vault = vault;
    }

    JSONObject read(JSONObject query, boolean lab) throws Exception {
        String root = lab ? HeartbeatNodes.LAB :
            HeartbeatNodes.SECOND.equals(client.nodes.selected()) ? HeartbeatNodes.SECOND : HeartbeatNodes.FIRST;
        try {
            return at(root, query);
        } catch (IOException unavailable) {
            if (lab) throw unavailable;
            // A private read restarts with a fresh challenge on the alternate built-in node.
            return at(root.equals(HeartbeatNodes.FIRST) ? HeartbeatNodes.SECOND : HeartbeatNodes.FIRST, query);
        }
    }

    private JSONObject at(String root, JSONObject query) throws Exception {
        switch (query.getString("action")) {
            case "network_stats": return client.nniAt(root,"network-stats",null);
            case "supply": return client.nniAt(root,"explorer/summary?limit=1",null);
            case "bancor_market": return client.nniAt(root,"bancor/market",null);
            case "bancor_market_trades": return client.nniAt(root,"bancor/trades",null);
            case "bancor_candles": return client.nniAt(root,candlePath(query),null);
            case "reward_credits":
                String owner=vault.boundOwner(), cursor=query.optString("cursor","");
                if (!owner.matches("[1-9A-HJ-NP-Za-km-z]{48,52}") || !owner.equals(vault.read("bound"))
                    || !cursor.matches("[A-Za-z0-9_-]{0,1024}")) throw new Client.Warning(INVALID);
                JSONObject page=client.nniAt(root,"explorer/addresses/"+owner+
                    "?per_page=100&transaction_kind=heartbeat_reward_credit"+
                    (cursor.isEmpty() ? "" : "&cursor="+cursor),null);
                if (!owner.equals(page.getJSONObject("account").getString("address"))) throw new Client.Warning(INVALID);
                return page.getJSONObject("activity");
            case "my_rewards": return signed(root, true);
            case "bancor_account": return signed(root, false);
            default: throw new IllegalArgumentException();
        }
    }

    static String candlePath(JSONObject query) throws Exception {
        int interval=query.getInt("interval"), count=query.getInt("count");
        if (!validInterval(interval) || count<1 || count>300) throw new IllegalArgumentException();
        return "bancor/candles?interval_seconds="+interval+"&limit="+count+"&price_kind=pool_marginal_usd_per_aic";
    }

    static boolean validInterval(int n) {
        return n==60 || n==300 || n==900 || n==3600 || n==14400 || n==86400 || n==604800 || n==31536000;
    }

    static boolean matches(JSONObject data, boolean rewards, boolean task, String pub, String owner) {
        String status = rewards ? (task ? "reward_query_challenge_created" : "heartbeat_rewards")
            : (task ? "bancor_account_challenge_created" : "bancor_account");
        return status.equals(data.optString("status")) && !owner.isEmpty() && !pub.isEmpty()
            && owner.equals(data.optString("asset_owner_pubkey")) && pub.equals(data.optString("device_pubkey"));
    }

    static boolean validTask(JSONObject data, boolean rewards, String pub, String owner, long now) {
        long expiry = data.optLong("expires_at_ts",0);
        String prefix = rewards ? "nni-reward-query-" : "nni-bancor-account-";
        return matches(data,rewards,true,pub,owner)
            && data.optString("task_id").matches(prefix+"[a-f0-9]{32}")
            && data.optString("challenge").matches("[a-f0-9]{64}")
            && expiry>now && expiry<=now+660;
    }

    private JSONObject signed(String root, boolean rewards) throws Exception {
        String owner=rewards ? vault.boundOwner() : vault.read("owner"), pub=Identity.existingPublicKey();
        if (pub.isEmpty() || owner.isEmpty() || !owner.equals(vault.read("bound")))
            throw new Client.Warning("请先绑定手机账户");
        String path=rewards ? "rewards/" : "bancor/account/";
        JSONObject task=client.nniAt(root,path+"request",new JSONObject()
            .put("device_pubkey",pub).put("client_user_key","agent-nni-control"));
        if (!validTask(task,rewards,pub,owner,System.currentTimeMillis()/1000)) throw new Client.Warning(INVALID);
        Identity chip=new Identity(app);
        if (!pub.equals(chip.pub)) throw new Client.Warning(INVALID);
        JSONObject reply=client.nniAt(root,path+"verify",new JSONObject()
            .put("task_id",task.getString("task_id")).put("signature",chip.sign(task.getString("challenge")))
            .put("page",1).put("per_page",100));
        if (!matches(reply,rewards,false,pub,owner) || reply.optInt("schema_version")!=1
            || task.optLong("authorization_epoch",-1)!=reply.optLong("authorization_epoch",-1)
            || !owner.equals(vault.read("bound"))) throw new Client.Warning(INVALID);
        reply.remove("device_pubkey");
        reply.remove("asset_owner_pubkey");
        reply.remove("authorization_epoch");
        return reply;
    }
}
