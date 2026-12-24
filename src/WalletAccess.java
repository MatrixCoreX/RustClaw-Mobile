package one.matrixai.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.KeyguardManager;
import android.content.Intent;
import android.os.SystemClock;
import android.text.InputFilter;
import android.text.InputType;
import android.util.JsonReader;
import android.util.JsonToken;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import java.io.StringReader;
import java.util.HashSet;
import org.json.JSONObject;

/** Runs on the activity thread. A pending authorization is never persisted or re-used. */
final class WalletAccess {
    private final Main app;
    private final Client client;
    private AlertDialog dialog;
    private WalletApproval approval;
    private int pending = -1;
    private boolean waiting, authenticated;
    private long deadline;

    WalletAccess(Main app, Client client) { this.app=app; this.client=client; }
    private boolean zh() { return "zh".equals(UiText.language(app)); }
    private String t(String cn,String en) { return zh() ? cn : en; }
    private static long now() { return System.currentTimeMillis()/1000L; }

    // JSONObject accepts duplicate keys on Android. Check the raw signed text first.
    private static void checkFlat(String raw) throws Exception {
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
        if (dialog!=null) { dialog.dismiss(); dialog=null; }
        if (id!=-1) app.walletResult(id,value,error);
    }
    private void cancel() {
        finish(null,t("操作已取消或已失效，请重新核对。","Cancelled or expired. Review the details again."));
    }
    private void show(AlertDialog next) {
        dialog=next;
        next.setOnCancelListener(d -> cancel());
        next.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (android.os.Build.VERSION.SDK_INT>=31) next.getWindow().setHideOverlayWindows(true);
        next.getWindow().getDecorView().setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        next.getWindow().getDecorView().setFilterTouchesWhenObscured(true);
        next.show();
        next.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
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
            boolean backup="walletBackup".equals(op);
            if (!backup) {
                if (!"walletAuthorize".equals(op) || raw.length()>16384) throw new SecurityException();
                JSONObject input=new JSONObject(raw);
                String payload=input.getString("payload"), removal=input.optString("removal","");
                checkFlat(payload);
                if (!removal.isEmpty()) checkFlat(removal);
                String owner = new Vault(app).read("owner");
                approval=new WalletApproval(payload,removal,owner,now(),zh());
            }
            String title = backup ? t("备份资产私钥","Back up private key") : t("核对签名内容","Review signature");
            String details = backup ? t("验证后将在本机显示私钥。请离线手抄，不要分享。","Your private key will appear on this phone. Write it down offline and never share it.")
                : approval.summary;
            show(new AlertDialog.Builder(app).setTitle(title).setMessage(details)
                .setNegativeButton(android.R.string.cancel,(d,w)->cancel())
                .setPositiveButton(t("验证身份","Verify identity"),(d,w)->authenticate(title)).create());
        } catch (Exception e) { cancel(); }
    }

    private void newAccount(boolean importing) {
        AlertDialog.Builder builder=new AlertDialog.Builder(app);
        EditText key = new EditText(app);
        if (importing) {
            key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            key.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
            key.setSaveEnabled(false);
            key.setFilters(new InputFilter[]{new InputFilter.LengthFilter(128)});
            key.setHint(t("输入备份的私钥","Enter your backup key"));
            builder.setView(key).setTitle(t("导入本机账户","Import local account"));
        } else {
            builder.setTitle(t("创建本机账户","Create local account"))
                .setMessage(t("新私钥仅保存在这台手机，请及时离线备份。","Your key stays on this phone. Make an offline backup."));
        }
        AlertDialog next=builder.setNegativeButton(android.R.string.cancel,(d,w)->cancel())
            .setPositiveButton(android.R.string.ok,(d,w)->{
                try {
                    if (!app.foreground()) throw new SecurityException();
                    String address=client.createWallet(importing ? key.getText().toString() : null);
                    finish(address,null);
                } catch (Exception ex) {
                    finish(null,t("请核对私钥和本机账户状态。","Check the backup and local account status."));
                }
            }).create();
        next.setOnDismissListener(d->key.getText().clear());
        show(next);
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
            String secret=client.localWalletSecret(approval!=null);
            if (approval!=null) { finish(approval.sign(secret,now()),null); return; }
            AlertDialog view=new AlertDialog.Builder(app)
                .setTitle(t("私钥 · 60 秒后隐藏","Private key · hidden after 60 seconds"))
                .setMessage(WalletKeys.backup(secret))
                .setPositiveButton(t("已记录，隐藏私钥","Backed up, hide key"),(d,w)->finish(true,null))
                .create();
            show(view);
            view.getWindow().getDecorView().postDelayed(()->{
                if (dialog==view) finish(true,null);
            },60000);
        } catch (Exception e) { cancel(); }
    }
    void pause() { if (dialog!=null || authenticated) cancel(); }
    void invalidate() { if (pending!=-1) cancel(); }
}
