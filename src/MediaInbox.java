package one.matrixai.mobile;

import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.WindowManager;
import android.widget.EditText;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import static android.content.Context.MODE_PRIVATE;
import static one.matrixai.mobile.MediaTransfer.ADMIN_BUSY;

/** Incoming shares are verified here. Neither their text nor their URL reaches the WebView. */
final class MediaInbox {
    private final Main host;
    private MediaTask pending;
    private MediaTransfer current;
    private boolean ready;

    MediaInbox(Main host){this.host=host;}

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

    private String t(String zh,String en){return "en".equals(UiText.language(host))?en:zh;}
    private void notice(String message){
        android.widget.Toast.makeText(host,message,android.widget.Toast.LENGTH_LONG).show();
    }
    void receive(Intent intent){
        if(!Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType()))return;
        String text;
        try{text=intent.getStringExtra(Intent.EXTRA_TEXT);}
        catch(RuntimeException invalid){text=null;}
        host.setIntent(new Intent());
        preview(text);
    }
    void paste(){
        EditText field=new EditText(host);
        field.setSaveEnabled(false);
        field.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO);
        field.setMaxLines(3);
        field.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(6500)});
        field.setHint(t("粘贴管理员签发的任务码","Paste the signed invitation"));
        AlertDialog dialog=new AlertDialog.Builder(host).setTitle(t("导入任务码","Import invitation"))
            .setMessage(t("只接收发给本机的一次性任务码。普通链接无效。","Use a one-time invitation signed for this phone."))
            .setView(field).setNegativeButton(t("取消","Cancel"),null)
            .setPositiveButton(t("验证并保存","Verify and save"),(d,w)->preview(field.getText().toString())).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (android.os.Build.VERSION.SDK_INT >= 31) dialog.getWindow().setHideOverlayWindows(true);
        dialog.getWindow().getDecorView().setFilterTouchesWhenObscured(true);
        dialog.show();
    }
    private void preview(String code){
        MediaTask task;
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(host.getAssets().open("media_owner.pub"),StandardCharsets.US_ASCII))){
            byte[] key=Base64.getDecoder().decode(reader.readLine());
            task=MediaTask.verify(code,key,target(host),now());
            if(host.getSharedPreferences("media_receipts",MODE_PRIVATE).contains(task.nonce))throw new IllegalArgumentException();
        }catch(Exception invalid){
            notice(t("任务码无效、已使用或已过期。请管理员重新签发。","Invalid, expired or used invitation. Ask the owner for a new one."));
            return;
        }
        if(!directImport(host)){
            notice(t("管理员任务未开启，可在设置中授权。","Admin invitations are off. Review access in Settings."));
        }else if(pending!=null || ADMIN_BUSY.get()){
            notice(t("已有管理员任务正在下载，请稍后再试。","An admin download is already running. Try again later."));
        }else{
            pending=task;
            startPending();
        }
    }
    void ready(){ready=true;startPending();}
    void stop(){
        pending=null;
        if(current!=null)current.cancel();
    }
    void startPending(){
        if(pending==null || !ready || !host.foreground() || !host.hasWindowFocus())return;
        MediaTask task=pending;
        pending=null;
        if(!directImport(host) || host.getSystemService(android.app.KeyguardManager.class).isKeyguardLocked())return;
        if(!ADMIN_BUSY.compareAndSet(false,true))return;
        if(!claim(host,task)){
            ADMIN_BUSY.set(false);
            notice(t("无法接收，请管理员重新签发。","Ask the owner for a new invitation."));
            return;
        }
        String site=task.source.pages[0];
        MediaTransfer job=new MediaTransfer(host.getApplicationContext(),task.share,
            (i,n)->host.runOnUiThread(()->host.mediaProgress(site,i,n)));
        current=job;
        host.mediaProgress(site,0,0);
        new Thread(()->{
            try{
                android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
                job.run(true);
            }
            catch(Exception ignored){ /* MediaLog stores the outcome without showing a dialog over chat. */ }
            finally{
                host.runOnUiThread(()->{
                    current=null;
                    ADMIN_BUSY.set(false);
                    host.mediaProgress("",0,0);
                });
            }
        },"media-save").start();
    }
}
