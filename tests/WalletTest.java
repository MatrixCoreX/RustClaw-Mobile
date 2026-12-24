package one.matrixai.mobile;

import org.json.JSONObject;
import java.nio.charset.StandardCharsets;

public final class WalletTest {
    private static void check(boolean value) {
        if (!value) throw new AssertionError("Wallet contract mismatch");
    }
    interface Work { void run() throws Exception; }
    private static void reject(Work work) throws Exception {
        try { work.run(); } catch (Exception expected) { return; }
        throw new AssertionError("Unexpected approval");
    }
    public static void main(String[] args) throws Exception {
        JSONObject fixture=new JSONObject(new String(System.in.readAllBytes(),StandardCharsets.UTF_8));
        String key=fixture.getString("key"),owner=fixture.getString("pub");
        JSONObject wallet=WalletKeys.create(key);
        String secret=wallet.getString("secret");
        long now=fixture.getLong("now");
        check(WalletKeys.containsBackup("Hello "+key+"。"));
        check(!WalletKeys.containsBackup(owner));
        check(wallet.getString("pub").equals(owner));
        check(WalletKeys.backup(secret).equals(key));
        JSONObject created=WalletKeys.create(null);
        check(WalletKeys.create(WalletKeys.backup(created.getString("secret"))).getString("pub").equals(created.getString("pub")));
        reject(()->WalletKeys.create("1"+key));
        reject(()->WalletKeys.create(""));
        reject(()->WalletKeys.create(owner));
        String removal=fixture.getJSONObject("remove").getString("payload");
        for (String name : new String[]{"transfer","trade","publish","remove"}) {
            JSONObject signed=fixture.getJSONObject(name);
            String payload=signed.getString("payload");
            String second=name.equals("transfer")?removal:"";
            WalletApproval intent=new WalletApproval(payload,second,owner,now,true);
            JSONObject result=intent.sign(secret,now+1);
            check(result.getString("signature").equals(signed.getString("signature")));
            check(!result.has("secret") && !result.toString().contains(secret));
            if (!second.isEmpty()) check(result.getString("removalSignature")
                .equals(fixture.getJSONObject("remove").getString("signature")));
            else reject(()->new WalletApproval(payload,removal,owner,now,true));
            reject(()->intent.sign(secret,now+601));
            reject(()->intent.sign(created.getString("secret"),now));
            reject(()->new WalletApproval(payload,"",fixture.getString("other"),now,true));
            reject(()->new WalletApproval(new JSONObject(payload).put("extra",1).toString(),"",owner,now,true));
        }
        String transfer=fixture.getJSONObject("transfer").getString("payload");
        for (JSONObject mismatch : new JSONObject[]{
            new JSONObject(transfer).put("authorization_mode","device"),
            new JSONObject(transfer).put("to_asset_owner_pubkey",owner),
            new JSONObject(transfer).put("amount_units","-1"),
            new JSONObject(transfer).put("expires_at_unix",now),
            new JSONObject(transfer).put("action","unrelated")}) {
            reject(()->new WalletApproval(mismatch.toString(),"",owner,now,false));
        }
        System.out.println("Native backup, transfer, trade, listing and withdrawal interop passed");
    }
}
