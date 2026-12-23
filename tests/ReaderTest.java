package one.matrixai.mobile;

import org.json.JSONObject;
public final class ReaderTest {
    private static void check(boolean ok) { if (!ok) throw new AssertionError(); }
    public static void main(String[] args) throws Exception {
        for (boolean rewards : new boolean[]{true,false}) {
            JSONObject task = new JSONObject().put("device_pubkey","device").put("asset_owner_pubkey","owner")
                .put("task_id",(rewards?"nni-reward-query-":"nni-bancor-account-")+"a".repeat(32))
                .put("status",rewards?"reward_query_challenge_created":"bancor_account_challenge_created")
                .put("challenge","3".repeat(64)).put("expires_at_ts",600);
            check(NniReader.validTask(task,rewards,"device","owner",100));
            check(!NniReader.validTask(task,!rewards,"device","owner",100));
            check(!NniReader.validTask(task,rewards,"other","owner",100));
            check(!NniReader.validTask(task,rewards,"device","other",100));
            check(!NniReader.validTask(task,rewards,"device","owner",600));
            task.put("task_id","nni-join-"+"a".repeat(32));
            check(!NniReader.validTask(task,rewards,"device","owner",100));
        }
        check(NniReader.validInterval(3600) && !NniReader.validInterval(-1));
        check(ChatReply.dailyLimit("requests_per_day_exceeded"));
        check(ChatReply.dailyLimit("tokens_per_day_exceeded"));
        check(!ChatReply.dailyLimit("key_inflight_limit_exceeded"));
        check(!ChatReply.dailyLimit("upstream_rate_limited"));
        JSONObject fn = new JSONObject().put("name","query_nni").put("arguments","{}");
        JSONObject msg = new JSONObject().put("tool_calls",new org.json.JSONArray()
            .put(new JSONObject().put("function",fn)));
        check(((JSONObject)ChatReply.parse(msg,true)).getJSONArray("queries").length()==1);
        fn.put("name","transfer");
        try { ChatReply.parse(msg,true); throw new AssertionError(); } catch(Client.Warning ignored) {}
        System.out.println("Signed NNI read challenge tests passed");
    }
}
