package one.matrixai.mobile;

import org.json.JSONObject;

/** The native confirmation pins both asset accounts and the existing chip. */
final class RewardBinding {
    final String previous,target,device;

    RewardBinding(String previous,String target,String device) {
        if (!previous.matches("[1-9A-HJ-NP-Za-km-z]{48,52}") ||
            !target.matches("[1-9A-HJ-NP-Za-km-z]{48,52}") || previous.equals(target) ||
            !device.matches("[0-9a-f]{128}")) throw new SecurityException();
        this.previous=previous;
        this.target=target;
        this.device=device;
    }
    private void checkIdentity(JSONObject obj) throws Exception {
        if (!device.equals(obj.get("device_pubkey")) || !target.equals(obj.get("asset_owner_pubkey")) ||
            obj.getLong("authorization_epoch")<=0) throw new SecurityException();
    }
    // A device-only challenge can reconcile a lost verification response. It cannot
    // authorize a replacement and must never be signed with an asset key.
    boolean needsOwner(JSONObject task,String pending,long now) throws Exception {
        checkIdentity(task);
        String id=task.getString("task_id"),raw=task.getString("challenge");
        long expires=task.getLong("expires_at_ts");
        if (!"challenge_created".equals(task.get("status")) || !"nni_join".equals(task.get("task_kind")) ||
            !id.matches("nni-join-[0-9a-f]{32}") || expires<=now || expires>now+660 ||
            !Boolean.FALSE.equals(task.get("previous_owner_signature_required"))) throw new SecurityException();
        if (Boolean.FALSE.equals(task.get("owner_signature_required"))) {
            if (!target.equals(pending) || !task.isNull("previous_asset_owner_pubkey") ||
                !raw.matches("[a-f0-9]{64}")) throw new SecurityException();
            return false;
        }
        if (!Boolean.TRUE.equals(task.get("owner_signature_required")) ||
            !previous.equals(task.get("previous_asset_owner_pubkey"))) throw new SecurityException();
        JSONObject p=new JSONObject(raw);
        checkIdentity(p);
        if (p.length()!=11 || p.getInt("schema_version")!=1 ||
            !"rebind_asset_owner".equals(p.get("action")) || !"nni-server-v1".equals(p.get("server_identity")) ||
            !previous.equals(p.get("previous_asset_owner_pubkey")) ||
            p.getLong("previous_device_authorization_epoch")<1 ||
            task.getLong("authorization_epoch")!=p.getLong("authorization_epoch") ||
            !id.equals(p.get("task_id")) || !p.getString("nonce").matches("[0-9a-f]{32}") ||
            expires!=p.getLong("expires_at_unix")) throw new SecurityException();
        return true;
    }
    void verifyReceipt(JSONObject task,JSONObject result) throws Exception {
        checkIdentity(result);
        if (!"joined".equals(result.get("status")) || !Boolean.TRUE.equals(result.get("joined")) ||
            !Boolean.TRUE.equals(result.get("compliant")) || !"active".equals(result.get("authorization_status")) ||
            !task.getString("task_id").equals(result.get("task_id")) ||
            task.getLong("authorization_epoch")!=result.getLong("authorization_epoch")) throw new SecurityException();
    }
}
