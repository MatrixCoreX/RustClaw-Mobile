package one.matrixai.mobile;

import android.app.*;
import android.content.Intent;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.IBinder;
import java.util.concurrent.*;
import org.json.JSONObject;

public final class Pulse extends Service implements SharedPreferences.OnSharedPreferenceChangeListener {
    private static final String CHANNEL="nni_presence";
    private static final int NOTICE=731;
    static volatile boolean active;
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
    private volatile boolean ended;
    private Vault vault;
    private Identity.Session session;
    private Client client;
    private static String describe(Exception e) {
        return e instanceof Client.Warning ? e.getMessage() : "连接中断，稍后自动重试";
    }
    static JSONObject status(Context app,Vault v) throws Exception {
        String result=v.read("lastPulse");
        JSONObject d=result.isEmpty()?new JSONObject():new JSONObject(result);
        if(d.has("message"))d.put("message",UiText.t(app,d.getString("message")));
        String owner=v.boundOwner();
        return d.put("active",active).put("bound",!owner.isEmpty()).put("boundOwner",owner);
    }
    private volatile String lastNotice="正在验证本机";
    private String channelLanguage;
    private void createChannel() {
        channelLanguage=UiText.language(this);
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL,UiText.t(this,"NNI 心跳状态"),NotificationManager.IMPORTANCE_LOW));
    }
    @Override public void onSharedPreferenceChanged(SharedPreferences prefs,String key) {
        if("language".equals(key))refreshNotificationLanguage();
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        if("system".equals(UiText.languageMode(this)))refreshNotificationLanguage();
    }
    private void refreshNotificationLanguage() {
        if(!active || ended || UiText.language(this).equals(channelLanguage))return;
        createChannel();
        getSystemService(NotificationManager.class).notify(NOTICE,notification(lastNotice));
    }
    private Notification notification(String text) {
        lastNotice=text;
        int flags=PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,Pulse.class).setAction("stop"),flags);
        return new Notification.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_sync_noanim)
            .setContentTitle(UiText.t(this,"NNI 奖励")).setContentText(UiText.t(this,text)).setOngoing(true).setOnlyAlertOnce(true)
            .setContentIntent(PendingIntent.getActivity(this,2,new Intent(this,Main.class)
                .setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),flags))
            .addAction(new Notification.Action.Builder(null,UiText.t(this,"关闭奖励"),stop).build()).build();
    }
    @Override public IBinder onBind(Intent i){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int id) {
        vault=new Vault(this);
        if(intent!=null && "stop".equals(intent.getAction())) {
            try {vault.write("enabled","0");} catch(Exception ignored) {}
            stopSelf(); return START_NOT_STICKY;
        }
        if(active) return START_STICKY;
        createChannel();
        getSharedPreferences("ui",0).registerOnSharedPreferenceChangeListener(this);
        startForeground(NOTICE,notification("正在验证本机"));
        active=true;
        client=new Client(getApplicationContext(),vault,getPackageName().endsWith(".lab"),"");
        worker.execute(this::beat);
        return START_STICKY;
    }
    private void beat() {
        int wait=65;
        String message;
        boolean confirmed=false;
        JSONObject state = new JSONObject();
        String owner="";
        try {
            if(ended || !"1".equals(vault.read("enabled"))) {stopSelf(); return;}
            owner=vault.boundOwner();
            if (owner.isEmpty()) {stopSelf(); return;}
            String prior=vault.read("lastPulse");
            if(!prior.isEmpty()) state=new JSONObject(prior);
            long remaining=state.optLong("next",state.optLong("time",0)+302)-System.currentTimeMillis()/1000;
            if (session==null && remaining>0 && remaining<=305) {
                getSystemService(NotificationManager.class).notify(NOTICE,notification("心跳运行中，等待下次确认"));
                if(!ended) worker.schedule(this::beat, remaining, TimeUnit.SECONDS);
                return;
            }
            if(session==null) session=new Identity.Session();
            Identity chip=new Identity(this);
            // Pin both halves to one node, even if the preference changes during this beat.
            String node = client.nodes.selected();
            JSONObject t=client.nniAt(node,"heartbeat/request",chip.claim()
                .put("agent_session_pubkey",session.pub).put("client_user_key","agent-mobile-heartbeat"));
            String task=t.getString("task_id"), c=t.getString("challenge");
            String prefix="nni-sim-heartbeat-v1:"+chip.pub+":"+chip.fingerprint+":"+session.pub+":";
            if(!task.matches("nni-heartbeat-[0-9a-f]{32}") || !c.startsWith(prefix) ||
                !c.substring(prefix.length()).matches("[0-9a-f]{64}") ||
                !owner.equals(t.getString("asset_owner_pubkey")) || !chip.pub.equals(t.getString("device_pubkey")))
                throw new Client.Warning("心跳验证未通过");
            if(ended) return;
            JSONObject response=new JSONObject().put("task_id",task)
                .put("signature",chip.sign(c)).put("agent_session_signature",session.sign(c));
            if(HeartbeatNodes.FIRST.equals(node) || HeartbeatNodes.SECOND.equals(node)) {
                // Optional, coarse runtime data for the admin device list. Never used for proof.
                String abi=android.os.Build.SUPPORTED_ABIS[0];
                if ("arm64-v8a".equals(abi)) response.put("device_arch","aarch64");
                if ("x86_64".equals(abi)) response.put("device_arch","x86_64");
                PhoneProof.attachReward(this,chip,t,response);
            }
            if(ended || !"1".equals(vault.read("enabled"))) return;
            JSONObject r=client.nniAt(node,"heartbeat/verify",response);
            if(!task.equals(r.getString("task_id")) || !"heartbeat_accepted".equals(r.getString("status")) ||
                !owner.equals(r.getString("asset_owner_pubkey")) || !chip.pub.equals(r.getString("device_pubkey")))
                throw new Client.Warning("未能核实本次心跳");
            wait=Math.max(60,r.getInt("request_interval_seconds"))+2;
            state.put("next",r.getLong("heartbeat_at_unix")+wait).put("confirmedNode",node);
            state.put("time",r.getLong("heartbeat_at_unix")).put("count",r.getLong("heartbeat_count"))
                .put("eligible",r.getBoolean("reward_eligible"));
            confirmed=true;
            message=r.getBoolean("reward_eligible") ? "心跳已确认，已参与本期奖励" : "心跳已确认，暂未计入奖励";
            if(r.getBoolean("reward_eligible") && response.has("android_compatibility"))
                message="基础检查通过，已按权重 1 参与本期奖励";
        } catch(Exception ex) {
            message=describe(ex);
        }
        if(ended) return;
        try {
            synchronized (Vault.class) {
                if (!owner.isEmpty() && owner.equals(vault.read("bound")))
                    vault.write("lastPulse",state.put("confirmed",confirmed).put("message",message).toString());
            }
            getSystemService(NotificationManager.class).notify(NOTICE,notification(message));
        } catch(Exception ignored) {}
        if(!ended) worker.schedule(this::beat,wait,TimeUnit.SECONDS);
    }
    @Override public void onDestroy() {
        getSharedPreferences("ui",0).unregisterOnSharedPreferenceChangeListener(this);
        ended=true; active=false; worker.shutdownNow(); stopForeground(true); super.onDestroy();
    }
}
