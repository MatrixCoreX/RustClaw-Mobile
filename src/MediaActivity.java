package one.matrixai.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.widget.EditText;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import static one.matrixai.mobile.MediaTransfer.BUSY;

/** A shared signed invitation requires an explicit, visible decision before any network access. */
public final class MediaActivity extends Activity {
    private AlertDialog dialog;
    private MediaTransfer transfer;
    private MediaTask pending;
    private boolean english;

    static boolean directImport(Context app){
        return app.getSharedPreferences("media_receiver",MODE_PRIVATE).getBoolean("directImport",false);
    }

    static synchronized String target(Context app) {
        SharedPreferences prefs=app.getSharedPreferences("media_receiver",MODE_PRIVATE);
        String id=prefs.getString("id","");
        if(id.isEmpty()){
            id=UUID.randomUUID().toString().replace("-","");
            if(!prefs.edit().putString("id",id).commit())return "";
        }
        return id;
    }
    private static long now(){return System.currentTimeMillis()/1000;}
    private static synchronized boolean claim(Context app,MediaTask task){
        SharedPreferences prefs=app.getSharedPreferences("media_receipts",MODE_PRIVATE);
        Map<String,Long> used=new HashMap<>();
        for(Map.Entry<String,?> entry:prefs.getAll().entrySet()){
            if(!(entry.getValue() instanceof Long))return false;
            used.put(entry.getKey(),(Long)entry.getValue());
        }
        if(!task.consume(used,now()))return false;
        SharedPreferences.Editor edit=prefs.edit().clear();
        for(Map.Entry<String,Long> entry:used.entrySet())edit.putLong(entry.getKey(),entry.getValue());
        return edit.commit();
    }

    private String t(String zh,String en){return english?en:zh;}
    private AlertDialog.Builder sheet(){
        return new AlertDialog.Builder(this).setTitle(t("接收媒体","Receive media"))
            .setOnCancelListener(d->finish());
    }
    private void show(AlertDialog.Builder builder){
        if(dialog!=null)dialog.dismiss();
        dialog=builder.create();
        dialog.getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
    }
    private void result(String text){
        show(sheet().setMessage(text).setPositiveButton(t("完成","Done"),(d,w)->finish()));
    }
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        english="en".equals(UiText.language(this));
        if(saved!=null || isFinishing()){finish();return;}
        Intent intent=getIntent();
        if(Intent.ACTION_SEND.equals(intent.getAction()) && "text/plain".equals(intent.getType())){
            String text;
            try{text=intent.getStringExtra(Intent.EXTRA_TEXT);}
            catch(RuntimeException invalid){text=null;}
            setIntent(new Intent());
            preview(text);
        }else if(intent.getAction()==null){
            EditText field=new EditText(this);
            field.setSaveEnabled(false);
            field.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO);
            field.setMaxLines(3);
            field.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(6500)});
            field.setHint(t("粘贴管理员签发的任务码","Paste the signed invitation"));
            show(sheet().setMessage(t("只接收发给本机的一次性任务码。普通链接无效。","Only a one-time invitation signed for this phone is valid. Plain links are not accepted."))
                .setView(field).setNegativeButton(t("取消","Cancel"),(d,w)->finish())
                .setPositiveButton(directImport(this)?t("验证并保存","Verify and save"):t("验证","Verify"),
                    (d,w)->preview(field.getText().toString())));
        }else finish();
    }
    private void preview(String code){
        MediaTask task;
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(getAssets().open("media_owner.pub"),StandardCharsets.US_ASCII))){
            byte[] key=Base64.getDecoder().decode(reader.readLine());
            task=MediaTask.verify(code,key,target(this),now());
            if(getSharedPreferences("media_receipts",MODE_PRIVATE).contains(task.nonce))throw new IllegalArgumentException();
        }catch(Exception invalid){
            result(t("任务码无效、已使用或已过期。请管理员核对接收码后重新签发。",
                "Invalid, expired or used invitation. Ask the owner to check the receiving ID and issue a new one."));
            return;
        }
        if(!directImport(this)){
            result(t("管理员任务未开启。可在设置中查看说明并授权。","Admin invitations are off. Review and enable them in Settings."));
            return;
        }
        pending=task;
        if(hasWindowFocus())startPending();
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(focused)startPending();
    }
    private void startPending(){
        if(pending==null || isFinishing() || isDestroyed())return;
        MediaTask task=pending;
        pending=null;
        if(!directImport(this) || getSystemService(android.app.KeyguardManager.class).isKeyguardLocked()){
            result(t("请先解锁并在设置中开启管理员任务。","Unlock your phone and enable admin invitations in Settings first."));
            return;
        }
        start(task);
    }
    private void start(MediaTask task){
        if(!BUSY.compareAndSet(false,true)){
            result(t("已有任务正在下载，请稍后再试。","Another download is running. Try again later."));
            return;
        }
        if(!claim(this,task)){
            BUSY.set(false);
            result(t("无法接收，请管理员重新签发。","Ask the owner for a new invitation."));
            return;
        }
        String origin=t("管理员任务 · ","Admin invitation · ")+task.share.getHost()+"\n\n";
        transfer=new MediaTransfer(getApplicationContext(),task.share,(current,count)->runOnUiThread(()->{
            if(!isDestroyed() && !isFinishing())dialog.setMessage(origin+t("正在保存 ","Saving ")+current+" / "+count);
        }));
        show(sheet().setMessage(origin+t("正在本机解析公开作品…","Reading the public post on this phone…"))
            .setNegativeButton(t("停止","Stop"),(d,w)->{transfer.cancel();finish();}));
        new Thread(()->{
            String message;
            try{
                transfer.run(true);
                message=t("已保存 ","Saved ")+transfer.saved+" / "+transfer.total+
                    (Build.VERSION.SDK_INT>=29?t(" 个文件。请在相册中查看。"," files. Check your gallery."):t(" 个文件到应用专属目录。"," files in app storage."));
            }catch(MediaTransfer.Missing e){
                message=t("未找到可公开下载的原文件。作品可能需要登录或不支持此格式。","No public original found. The post may require login or use an unsupported format.");
            }catch(Exception failure){
                message=t("下载未完成，请检查网络、作品权限和可用空间。已保存 ","Download incomplete. Check network, access and free space. Saved ")+transfer.saved;
            }finally{ BUSY.set(false); }
            String summary=origin+message;
            runOnUiThread(()->{if(!isDestroyed() && !isFinishing() && !transfer.cancelled()){
                transfer=null;
                result(summary);
            }});
        },"media-save").start();
    }
    @Override protected void onStop(){
        super.onStop();
        if(transfer!=null){transfer.cancel();finish();}
    }
    @Override protected void onDestroy(){
        if(transfer!=null)transfer.cancel();
        if(dialog!=null)dialog.dismiss();
        super.onDestroy();
    }
}
