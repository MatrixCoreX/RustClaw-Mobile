package one.matrixai.mobile;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.os.SystemClock;
import android.text.InputFilter;
import android.text.InputType;
import android.util.JsonReader;
import android.util.JsonToken;
import android.widget.TextView;
import java.util.concurrent.Executor;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import java.io.StringReader;
import java.util.HashSet;
import org.json.JSONObject;

/** Runs on the activity thread. A pending authorization is never persisted or re-used. */
final class WalletAccess {
    private final Main app;
    private final Client client;
    private final Executor worker;
    private AppSheet dialog;
    private RewardBinding binding;
    private String backupOwner;
    private WalletApproval approval;
    private int pending = -1;
    private boolean waiting, authenticated;
    private long deadline;

    WalletAccess(Main app, Client client, Executor worker) { this.app=app; this.client=client; this.worker=worker; }
    private boolean zh() { return "zh".equals(UiText.language(app)); }
    private String t(String cn,String en) { return zh() ? cn : en; }
    private static long now() { return System.currentTimeMillis()/1000L; }

    // JSONObject accepts duplicate keys on Android. Check the raw signed text first.
    static void checkFlat(String raw) throws Exception {
        if (raw.length()>8192) throw new SecurityException();
        try (JsonReader in = new JsonReader(new StringReader(raw))) {
            in.setLenient(false);
            HashSet<String> keys = new HashSet<>();
            in.beginObject();
            while (in.hasNext()) {
                if (!keys.add(in.nextName()) || keys.size()>32) throw new SecurityException();
                JsonToken token=in.peek();
                if (token!=JsonToken.NULL && token!=JsonToken.STRING && token!=JsonToken.NUMBER)
                    throw new SecurityException();
                in.skipValue();
            }
            in.endObject();
            if (in.peek()!=JsonToken.END_DOCUMENT) throw new SecurityException();
        }
    }

    private void finish(Object value, String error) {
        int id=pending;
        pending=-1;
        waiting=authenticated=false;
        approval=null;
        binding=null;
        backupOwner=null;
        if (dialog!=null) { dialog.dismiss(); dialog=null; }
        if (id!=-1) app.walletResult(id,value,error);
    }
    private void cancel() {
        finish(null,t("操作已取消或已失效，请重新核对。","Cancelled or expired. Review the details again."));
    }
    private void show(AppSheet next) {
        dialog=next;
        next.setOnCancelListener(d->{if(dialog==next)cancel();});
        next.show();
    }
    private void review(String title,String details) {
        AppSheet next=new AppSheet(app,title);
        next.note(details);
        next.button(t("验证身份","Verify identity"),true,()->{
            next.dismiss();
            authenticate(title);
        });
        next.cancelButton();
        show(next);
    }
    void start(int id,String op,String raw) {
        if (pending!=-1 || !app.foreground() || !app.hasWindowFocus() || id<0) {
            app.walletResult(id,null,t("请在应用前台完成当前操作。","Finish the current action in the app."));
            return;
        }
        pending=id;
        try {
            if ("walletCreate".equals(op) || "walletImport".equals(op)) {
                newAccount("walletImport".equals(op));
                return;
            }
            if (raw.length()>16384) throw new SecurityException();
            JSONObject input=new JSONObject(raw);
            if ("walletRebind".equals(op)) {
                binding=client.reviewBinding(input.getString("previous"),input.getString("target"));
                review(t("确认设备换绑","Confirm device relink"),
                    t("原奖励账户","Current reward account")+"\nPUB_K1_"+binding.previous+
                    "\n\n"+t("新奖励账户","New reward account")+"\nPUB_K1_"+binding.target+
                    "\n\n"+t("换绑后，本机后续奖励计入新账户。原账户的余额和私钥保留，不会转账。",
                        "Future rewards for this phone go to the new account. Both keys and all existing balances stay in place. No funds are transferred."));
                return;
            }
            String owner = new Vault(app).read("owner");
            if ("walletBackup".equals(op)) {
                if(owner.isEmpty() || !owner.equals(input.getString("owner")))throw new SecurityException();
                backupOwner=owner;
                review(t("备份资产私钥","Back up private key"),"PUB_K1_"+owner+"\n\n"+
                    t("验证后将显示这把私钥。请在安全环境中离线备份，任何拿到私钥的人都能动用资产。",
                      "After verification, back up this key offline in a private place. Anyone with it can spend your funds."));
                return;
            }
            if (!"walletAuthorize".equals(op)) throw new SecurityException();
            String payload=input.getString("payload"), removal=input.optString("removal","");
            checkFlat(payload);
            if (!removal.isEmpty()) checkFlat(removal);
            approval=new WalletApproval(payload,removal,owner,now(),zh());
            review(t("核对签名内容","Review signature"),approval.summary);
        } catch (Exception e) { cancel(); }
    }

    private void newAccount(boolean importing) {
        AppSheet next=new AppSheet(app,importing?t("导入私钥","Import private key"):t("创建本机账户","Create local account"));
        EditText key=new EditText(next.getContext());
        if (importing) {
            next.note(t("请输入 K1 私钥。导入后切换到该钱包，原钱包和奖励绑定保留。",
                "Enter a K1 private key. This selects the imported wallet and keeps existing wallets and reward links."));
            key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            key.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
            key.setFilters(new InputFilter[]{new InputFilter.LengthFilter(128)});
            key.setHint(t("输入备份的私钥","Enter your backup key"));
            next.field(key);
        } else {
            next.note(t("新私钥加密保存在本机，请及时离线备份。","Your key stays encrypted on this phone. Make an offline backup."));
        }
        next.button(importing?t("导入并切换","Import and switch"):t("创建账户","Create account"),true,()->{
            try {
                if (!app.foreground()) throw new SecurityException();
                String address=client.createWallet(importing ? key.getText().toString() : null);
                finish(address,null);
            } catch (Exception ex) {
                finish(null,t("请核对私钥和本机账户状态。","Check the backup and local account status."));
            }
        });
        next.cancelButton();
        next.setOnDismissListener(d->key.getText().clear());
        show(next);
    }

    private void submitBinding(RewardBinding approved) {
        worker.execute(()->{
            try {
                String linked=client.rebind(approved);
                app.runOnUiThread(()->{ if(binding==approved)finish(linked,null); });
            } catch(Exception e) {
                app.runOnUiThread(()->{
                    if(binding!=approved)return;
                    String failure=e instanceof Client.Warning ? UiText.t(app,e.getMessage()) :
                        t("未确认换绑结果，请检查网络后选择同一账户重试。","Relink not confirmed. Check the connection and retry with the same account.");
                    finish(null,failure);
                });
            }
        });
    }

    private void showBackup(String secret) {
        AppSheet next=new AppSheet(app,t("资产私钥","Private key"));
        TextView countdown=next.timerBadge();
        next.note(t("长按可选取并复制部分文字。请勿分享私钥，建议离线手抄。",
            "Long-press to select and copy part of the key. Write it down offline. Never share it."));
        TextView feedback=new TextView(next.getContext());
        PrivateKeyView key=new PrivateKeyView(next.getContext(),WalletKeys.backup(secret),feedback,zh());
        next.field(key);
        next.note(t("复制 60 秒后会尝试清除剪贴板中的私钥。输入法或同步设备仍可能保留副本。",
            "The app tries to clear the copied key after 60 seconds. Keyboards or synced devices may keep copies."));
        next.button(t("复制完整私钥","Copy full private key"),false,key::copyAll);
        next.feedback(feedback);
        next.button(t("隐藏并关闭","Hide and close"),true,()->finish(true,null));
        Runnable timer=new Runnable(){
            @Override public void run(){
                if(dialog!=next)return;
                long left=key.lifetime.secondsLeft(SystemClock.elapsedRealtime());
                if(left<=0){finish(true,null);return;}
                countdown.setText(t(left+" 秒后自动隐藏","Hides in "+left+" seconds"));
                countdown.postDelayed(this,1000L);
            }
        };
        next.setOnDismissListener(d->{countdown.removeCallbacks(timer);key.setText("");});
        show(next);
        timer.run();
    }

    private void authenticate(String title) {
        dialog=null;
        try {
            if (!app.foreground()) throw new SecurityException();
            KeyguardManager service=app.getSystemService(KeyguardManager.class);
            if (!service.isDeviceSecure()) throw new SecurityException();
            Intent challenge=service.createConfirmDeviceCredentialIntent(title,null);
            if (challenge==null) throw new SecurityException();
            deadline=SystemClock.elapsedRealtime()+120000L;
            waiting=true;
            app.startActivityForResult(challenge,902);
        } catch (Exception e) {
            finish(null,t("需要通过手机锁屏验证，请先设置解锁密码。","Set a screen lock to verify your identity."));
        }
    }

    void result(int result) {
        if (!waiting || pending==-1) return;
        waiting=false;
        if (result!=Activity.RESULT_OK || SystemClock.elapsedRealtime()>=deadline) { cancel(); return; }
        authenticated=true;
        if (app.foreground()) resume();
    }
    void resume() {
        if (!authenticated) return;
        authenticated=false;
        try {
            if (!app.foreground() || SystemClock.elapsedRealtime()>=deadline) throw new SecurityException();
            if(binding!=null){ submitBinding(binding); return; }
            String secret=client.localWalletSecret(approval!=null);
            if (approval!=null) { finish(approval.sign(secret,now()),null); return; }
            if (backupOwner==null || !backupOwner.equals(WalletKeys.address(secret))) throw new SecurityException();
            showBackup(secret);
        } catch (Exception e) { cancel(); }
    }
    void pause() { if (dialog!=null || authenticated) cancel(); }
    void invalidate() { if (pending!=-1) cancel(); }
}
