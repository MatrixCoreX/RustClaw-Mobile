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
    private static void testBackupWindow() {
        BackupWindow view=new BackupWindow(1000);
        check(view.secondsLeft(1000)==60 && view.secondsLeft(60999)==1);
        check(view.secondsLeft(61000)==0 && view.secondsLeft(72000)==0);
        check(!view.canClear(61000,null));
        BackupWindow first=new BackupWindow(2000,"one"), next=new BackupWindow(6000,"two");
        check(!first.canClear(61999,"one") && first.canClear(62000,"one"));
        check(!first.canClear(62000,null) && !first.canClear(62000,"two"));
        check(!next.canClear(62000,"two") && next.canClear(66000,"two"));
        check(!next.canClear(70000,"unrelated"));
        System.out.println("Backup expiry, clipboard replacement and repeated copy passed");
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
        WalletAccounts accounts=new WalletAccounts("",owner);
        String other=fixture.getString("other");
        check(accounts.slot(owner).equals("wallet"));
        reject(()->accounts.slot(other));
        check(accounts.add(other)==1 && accounts.add(other)==1);
        WalletAccounts reopened=new WalletAccounts(accounts.addresses().toString(),other);
        check(reopened.slot(owner).equals("wallet") && reopened.slot(other).equals("wallet.1"));
        reject(()->new WalletAccounts(accounts.addresses().toString(),created.getString("pub")));
        reject(()->new WalletAccounts(new org.json.JSONArray().put(owner).put(owner).toString(),owner));
        testBackupWindow();
        testBinding(owner,other,now);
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

    private static void testBinding(String old,String next,long now) throws Exception {
        String chip="a".repeat(128),id="nni-join-"+"2".repeat(32);
        RewardBinding approved=new RewardBinding(old,next,chip);
        reject(()->new RewardBinding(old,old,chip));
        JSONObject payload=new JSONObject().put("action","rebind_asset_owner").put("schema_version",1)
            .put("server_identity","nni-server-v1").put("previous_asset_owner_pubkey",old)
            .put("asset_owner_pubkey",next).put("device_pubkey",chip).put("task_id",id)
            .put("authorization_epoch",3).put("previous_device_authorization_epoch",1)
            .put("nonce","a".repeat(32)).put("expires_at_unix",now+600);
        JSONObject task=new JSONObject().put("status","challenge_created").put("task_kind","nni_join")
            .put("task_id",id).put("asset_owner_pubkey",next).put("previous_asset_owner_pubkey",old)
            .put("device_pubkey",chip).put("authorization_epoch",3).put("expires_at_ts",now+600)
            .put("owner_signature_required",true).put("previous_owner_signature_required",false)
            .put("challenge",payload.toString());
        check(approved.needsOwner(task,"",now));
        reject(()->approved.needsOwner(task,"",now+600));
        for (String key : new String[]{"action","server_identity","asset_owner_pubkey","device_pubkey",
              "authorization_epoch","task_id","previous_device_authorization_epoch","previous_asset_owner_pubkey",
              "nonce","expires_at_unix","extra"}) {
            JSONObject altered=new JSONObject(payload.toString()).put(key,"invalid");
            reject(()->approved.needsOwner(new JSONObject(task.toString()).put("challenge",altered.toString()),"",now));
        }
        JSONObject receipt=new JSONObject().put("status","joined").put("task_id",id)
            .put("asset_owner_pubkey",next).put("device_pubkey",chip).put("authorization_epoch",3)
            .put("authorization_status","active").put("compliant",true).put("joined",true);
        approved.verifyReceipt(task,receipt);
        for (String key : new String[]{"status","task_id","asset_owner_pubkey","device_pubkey",
                "authorization_epoch","authorization_status","joined","compliant"})
            reject(()->approved.verifyReceipt(task,new JSONObject(receipt.toString()).put(key,"invalid")));
        task.put("owner_signature_required",false).put("previous_asset_owner_pubkey",JSONObject.NULL)
            .put("challenge","a".repeat(64));
        reject(()->approved.needsOwner(task,"",now));
        check(!approved.needsOwner(task,next,now));
        System.out.println("Wallet slots, chip relink validation and lost receipt recovery passed");
    }
}
