package one.matrixai.mobile;

import android.content.Context;
import android.content.Intent;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

/** All network IO lives here. Web content can only select named actions. */
final class Client {
    static class Warning extends Exception { Warning(String s) { super(s); } }
    static final class SellBalanceChanged extends Warning {
        SellBalanceChanged(){super("在售总量超过可用余额，请减少数量或下架其他卖单");}
    }
    static final class Exhausted extends Warning { Exhausted() { super(ChatReply.EXHAUSTED); } }
    static final class RelayUnauthorized extends Exception {}
    private final ModelRelay relay;
    private final Vault vault;
    private final boolean lab;
    final HeartbeatNodes nodes;
    private final String label;
    private final Context app;
    private volatile MediaTransfer localDownload;

    void stopLocalDownload(){
        MediaTransfer current=localDownload;
        if(current!=null)current.cancel();
    }

    private JSONObject saveLocal(String text) throws Exception {
        URI share=LocalShare.parse(text);
        if(share==null)throw new IllegalArgumentException();
        if(!MediaTransfer.LOCAL_BUSY.compareAndSet(false,true))return new JSONObject().put("status","busy");
        try{
            MediaTransfer current=new MediaTransfer(app,share,(i,n)->{});
            localDownload=current;
            String status;
            try {
                current.run(false);
                status=current.saved==current.total?"saved":"partial";
            }catch(MediaTransfer.Missing e){status="unavailable";}
            catch(MediaTransfer.TooLarge e){status=current.saved>0?"partial":"tooLarge";}
            catch(Exception e){status=current.cancelled()?"stopped":"failed";}
            return new JSONObject().put("status",status).put("total",current.total)
                .put("saved",current.saved).put("bytes",current.bytes)
                .put("gallery",android.os.Build.VERSION.SDK_INT>=29);
        }finally{localDownload=null;MediaTransfer.LOCAL_BUSY.set(false);}
    }

    Client(Context app, Vault vault, boolean lab, String label) {
        this.app = app; this.vault = vault; this.lab = lab; this.label = label;
        this.nodes = new HeartbeatNodes(app,lab);
        this.relay = new ModelRelay(app,vault,this);
    }

    private JSONObject fetch(String url, JSONObject body, String token) throws Exception {
        return fetch(url,body,token,false);
    }

    JSONObject relayFetch(String url, JSONObject body, String token) throws Exception {
        if(lab)throw new Warning("此操作未开放");
        return fetch(url,body,token,true);
    }

    private static String relayError(HttpURLConnection c) {
        try(InputStream in=c.getErrorStream();ByteArrayOutputStream body=new ByteArrayOutputStream()){
            if(in==null)return "";
            byte[] buf=new byte[512];
            for(int n;(n=in.read(buf))!=-1;){
                if(body.size()+n>4096)return "";
                body.write(buf,0,n);
            }
            return new JSONObject(body.toString("UTF-8")).getJSONObject("error").getString("code");
        }catch(Exception ignored){return "";}
    }

    private JSONObject fetch(String url, JSONObject body, String token, boolean hosted) throws Exception {
        HttpURLConnection c = (HttpURLConnection)new URL(url).openConnection();
        try {
            c.setConnectTimeout(10000);
            c.setReadTimeout(token!=null?95000:url.endsWith("/work/verify")?35000:18000);
            c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Accept","application/json");
            if (token!=null && !token.isEmpty()) c.setRequestProperty("Authorization","Bearer " + token);
            if (body != null) {
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] b = body.toString().getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(b.length);
                try (OutputStream out = c.getOutputStream()) { out.write(b); }
            }
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) throw new Warning("地址发生跳转，请填写最终服务地址");
            if (hosted && code>=400) {
                if (code==401 && token!=null) throw new RelayUnauthorized();
                String reason=relayError(c);
                if("android_proof_rejected".equals(reason))throw new Warning(PhoneProof.DENIED);
                if("android_proof_unavailable".equals(reason))throw new Warning(PhoneProof.RETRY);
                if("device_blocked".equals(reason))throw new Warning("管理员已停用本机的 LLM 额度。解除后请重试。");
                if("device_capacity".equals(reason))throw new Warning("设备名额暂满，请稍后重试");
                if("device_not_allowlisted".equals(reason))throw new Warning("服务暂未开放自动配置，可使用自己的 API Key");
                if (code==401 || code==403) throw new Warning("本机尚未获得模型额度，请联系管理员");
                if (ChatReply.dailyLimit(reason)) throw new Exhausted();
                if (code==429) throw new Warning(ChatReply.THROTTLED);
                throw new Warning("模型请求失败，状态码 " + code);
            }
            if (token!=null && code>=400) throw new Warning(code == 401 || code == 403 ?
                "模型授权失败，请检查 API Key" : "模型请求失败，状态码 " + code);
            InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
            if (in == null) throw new Warning("服务暂不可用 " + code);
            try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] b = new byte[8192];
                for (int n; (n = stream.read(b)) != -1; ) {
                    if (out.size()+n > 2000000) throw new Warning("服务响应过大，请稍后重试");
                    out.write(b,0,n);
                }
                try { return new JSONObject(out.toString("UTF-8")); }
                catch (JSONException bad) { throw new Warning("服务返回异常 " + code); }
            }
        } finally { c.disconnect(); }
    }

    private JSONObject nni(String path, JSONObject body) throws Exception {
        return nniAt(lab ? HeartbeatNodes.LAB : HeartbeatNodes.FIRST, path, body);
    }

    JSONObject nniAt(String root, String path, JSONObject body) throws Exception {
        JSONObject r;
        try { r = fetch(root+"/v1/nni/server/"+path,body,null); }
        catch (IOException ex) {
            if (lab || body!=null) throw ex;
            r = fetch(HeartbeatNodes.SECOND+"/v1/nni/server/"+path,null,null);
        }
        if (!r.optBoolean("ok")) {
            String e = r.optString("error","");
            if (path.startsWith("assets/c2c/")) {
                switch (e) {
                case "nni_c2c_unavailable": throw new Warning("信息已下架或过期，请刷新");
                case "nni_c2c_expired": throw new Warning("请检查手机时间并重新验证");
                case "nni_c2c_unbound": throw new Warning("请先在奖励设置中绑定本机资产账户");
                case "nni_c2c_signature": throw new Warning("发布签名校验失败，请核对本机账户");
                case "nni_c2c_limit": throw new Warning("已有 10 条发布，请先下架不再需要的信息");
                case "nni_c2c_insufficient_balance": throw new SellBalanceChanged();
                case "not_found": throw new Warning("C2C 交易服务暂不可用，请稍后重试");
                }
            }
            if ("nni_android_proof_rejected".equals(e)) throw new Warning(PhoneProof.DENIED);
            if ("nni_android_proof_unavailable".equals(e)) throw new Warning(PhoneProof.RETRY);
            if (e.contains("interval_active") || e.contains("rate_limit")) throw new Warning("请求间隔未到，请稍后重试");
            if (e.contains("fingerprint_bound")) throw new Warning("这台设备已经绑定过其他模拟芯片");
            if (e.contains("balance") || e.contains("insufficient")) throw new Warning("可用余额不足");
            if (e.contains("not_found")) throw new Warning("账户尚无记录，请核对地址或等待到账");
            if (e.contains("expired")) throw new Warning("确认已过期，请重新获取");
            if (e.contains("minimum") || e.contains("too_small")) throw new Warning("金额低于当前可交易数量");
            throw new Warning(e.matches("nni_[a-z0-9_]{1,80}") ? "服务未受理 · "+e : "服务未受理，请稍后重试");
        }
        return r.getJSONObject("data");
    }

    long checkNode(String root) throws Exception {
        long start = android.os.SystemClock.elapsedRealtime();
        JSONObject response = fetch(root+"/v1/health", null, null);
        JSONObject data = response.optJSONObject("data");
        if (!response.optBoolean("ok") || data == null || !"ok".equals(data.optString("status"))
                || !"nni-server".equals(data.optString("service")) || data.optInt("api_protocol_version") != 1
                || !"nni-main".equals(data.optString("network_id")) || !"nni-cluster-1".equals(data.optString("cluster_id"))
                || !"external".equals(data.optString("settlement_mode")))
            throw new Warning("节点未通过 NNI 网络检查，请核对地址");
        return android.os.SystemClock.elapsedRealtime()-start;
    }

    private JSONObject settings() throws Exception {
        String saved = vault.read("model");
        if (!saved.isEmpty()) {
            JSONObject direct = new JSONObject(saved);
            if (lab || !direct.optString("key").isEmpty()) return direct;
        }
        return new JSONObject().put("url", lab ? "http://127.0.0.1:18944/v1" : "")
            .put("model", lab ? "default" : "").put("key","");
    }

    private JSONObject publicSettings() throws Exception {
        JSONObject d = settings();
        boolean ok = lab || !d.optString("key").isEmpty();
        d.remove("key");
        boolean hosted=!lab && relay.enabled();
        return d.put("directReady",ok).put("relay",hosted).put("ready",ok || hosted);
    }

    private JSONObject update(JSONObject input) throws Exception {
        String url = input.getString("url").trim().replaceAll("/+$","");
        String model = input.getString("model").trim();
        String key = input.optString("key").trim();
        URI uri = new URI(url);
        if ((!url.startsWith("https://") && !(lab && url.equals("http://127.0.0.1:18944/v1"))) ||
                uri.getRawUserInfo()!=null || uri.getRawQuery()!=null || uri.getFragment()!=null ||
                uri.getHost()==null || url.contains("\\") || model.length()>120 || model.isEmpty()) {
            throw new Warning("请填写 HTTPS 服务地址和模型名称");
        }
        JSONObject old = settings();
        if (!input.optBoolean("remove") && key.isEmpty() && url.equals(old.getString("url"))) key = old.getString("key");
        if (input.optBoolean("remove")) key = "";
        if (key.isEmpty() && !lab && !input.optBoolean("remove")) throw new Warning("请为这个地址填写 API Key");
        vault.write("model",new JSONObject().put("model",model).put("url",url).put("key",key).toString());
        if(!lab)relay.disable();
        return publicSettings();
    }

    private Object chat(JSONObject input) throws Exception {
        boolean hosted=!lab && relay.enabled();
        JSONObject conf = hosted ? null : settings();
        if (!hosted && conf.getString("key").isEmpty() && !lab) throw new Warning("请先配置模型");
        JSONArray turns = input.getJSONArray("messages"), messages = new JSONArray();
        String instruction = ChatReply.instruction(hosted,input);
        if(!instruction.isEmpty())messages.put(new JSONObject().put("role","system").put("content",instruction));
        for (int i=Math.max(0,turns.length()-19); i<turns.length(); i++) {
            JSONObject m = turns.getJSONObject(i);
            if(m.optBoolean("local",false))continue;
            String text = m.getString("content");
            if (text.length()>24000) text=text.substring(0,24000);
            messages.put(new JSONObject().put("role",m.getString("role").equals("assistant")?"assistant":"user").put("content",text));
        }
        JSONObject body=new JSONObject().put("messages",messages)
            .put("model",hosted?"default":conf.getString("model")).put("stream",false);
        boolean useTool=input.has("tool") && !input.has("observations");
        if(useTool){
            JSONObject tool=input.getJSONObject("tool");
            if(!ChatReply.TOOL.equals(tool.getJSONObject("function").getString("name")))throw new IllegalArgumentException();
            body.put("tools",new JSONArray().put(tool)).put("tool_choice","auto");
        }
        if (WalletKeys.containsBackup(body.toString())) throw new Warning("不能将资产私钥发送给模型");
        JSONObject r = hosted ? relay.chat(body) : fetch(conf.getString("url")+"/chat/completions",
            body,conf.getString("key"));
        if (!r.has("choices")) throw new Warning("未收到模型回复，请检查模型名称和额度");
        return ChatReply.parse(r.getJSONArray("choices").getJSONObject(0).getJSONObject("message"),useTool);
    }

    private void checkPostingOwner(String pub) throws Exception {
        if(pub.isEmpty() || !vault.hasWallet() || "1".equals(vault.read("watchOnly")) ||
            !pub.equals(vault.read("owner")) || !pub.equals(vault.read("address")))
            throw new Warning("请切换至持有私钥的本机账户");
    }

    synchronized String createWallet(String backup) throws Exception {
        if (backup==null && vault.hasWallet()) throw new Warning("本机已有资产账户");
        JSONObject wallet = WalletKeys.create(backup);
        String owner = wallet.getString("pub");
        vault.saveWallet(wallet.toString(), owner);
        return owner;
    }

    synchronized String localWalletSecret(boolean signing) throws Exception {
        String owner = vault.read("owner");
        if (signing) checkPostingOwner(owner);
        return walletSecret(owner);
    }

    private String walletSecret(String owner) throws Exception {
        JSONObject wallet = new JSONObject(vault.read(vault.accounts().slot(owner)));
        String secret = wallet.getString("secret");
        if (!owner.equals(wallet.getString("pub")) || !owner.equals(WalletKeys.address(secret)))
            throw new SecurityException();
        return secret;
    }

    RewardBinding reviewBinding(String previous,String target) throws Exception {
        checkPostingOwner(vault.read("owner"));
        if (!previous.equals(vault.boundOwner()) || !vault.accounts().contains(target)) throw new SecurityException();
        return new RewardBinding(previous,target,Identity.existingPublicKey());
    }

    // Native credential confirmation is required. There is no WebView operation for submitting a signed task.
    synchronized String rebind(RewardBinding approved) throws Exception {
        RewardBinding current=reviewBinding(approved.previous,approved.target);
        if (!current.device.equals(approved.device)) throw new SecurityException();
        Identity chip=new Identity(app);
        if (!approved.device.equals(chip.pub)) throw new SecurityException();
        String root=lab ? HeartbeatNodes.LAB :
            (HeartbeatNodes.SECOND.equals(nodes.selected()) ? HeartbeatNodes.SECOND : HeartbeatNodes.FIRST);
        JSONObject task=nniAt(root,"join/request",chip.claim().put("client_user_key","agent-nni-control")
            .put("asset_owner_pubkey",approved.target).put("replace_existing_owner",true));
        String text=task.getString("challenge");
        if (task.optBoolean("owner_signature_required")) WalletAccess.checkFlat(text);
        boolean sign=approved.needsOwner(task,vault.read("pendingBinding"),System.currentTimeMillis()/1000L);
        JSONObject proof=new JSONObject().put("task_id",task.getString("task_id")).put("signature",chip.sign(text));
        if (sign) proof.put("owner_signature",Identity.ownerSign(walletSecret(approved.target),text));
        if (!lab) PhoneProof.attach(app,"heartbeat",chip.pub,task,proof);
        // A lost response must be recoverable without silently assuming the new owner.
        if (!approved.previous.equals(vault.boundOwner())) throw new SecurityException();
        vault.write("pendingBinding",approved.target);
        JSONObject result=nniAt(root,"join/verify",proof);
        approved.verifyReceipt(task,result);
        vault.finishRebind(approved.previous,approved.target);
        return approved.target;
    }

    Object call(String op, JSONObject data) throws Exception {
        switch (op) {
        case "saveLocal":return saveLocal(data.getString("share"));
        case "stopLocal":stopLocalDownload();return true;
        case "mediaLog":return MediaLog.list(app);
        case "directImport":
            if(!app.getSharedPreferences("media_receiver",0).edit()
                .putBoolean("directImport",data.getBoolean("allow")).commit())throw new IllegalStateException();
            return MediaInbox.directImport(app);
        case "checkUpdate":
            if (lab) throw new Warning("此操作未开放");
            return Updates.check(app, Updates.product(app), data.optBoolean("manual"));
        case "updateStatus":
        case "updateSetting":
        case "downloadUpdate":
            if (lab) throw new Warning("此操作未开放");
            return UpdateDownload.status(app, Updates.product(app), op, data);
        case "updateLater":
            Updates.later(app, data.getString("version"));
            return true;
        case "init": return new JSONObject().put("name",label).put("language",UiText.language(app))
            .put("version",Updates.installed(app)).put("phoneBrand",android.os.Build.BRAND).put("manufacturer",android.os.Build.MANUFACTURER)
            .put("verification",new DeviceProviders(app).description(app))
            .put("directImport",MediaInbox.directImport(app))
            .put("taskMB",MediaTask.TASK_MB).put("imageMB",MediaTask.IMAGE_MB)
            .put("adminDir",android.os.Build.VERSION.SDK_INT>=29?MediaTransfer.ADMIN_DIR:
                "Android/data/"+app.getPackageName()+"/files/"+MediaTransfer.ADMIN_DIR)
            .put("askMedia",!app.getSharedPreferences("media_receiver",0).contains("directImport"))
            .put("languageMode",UiText.languageMode(app)).put("mediaTarget",MediaInbox.target(app)).put("settings",publicSettings())
            .put("history",vault.read("history")).put("address",vault.read("address"))
            .put("wallets",vault.accounts().addresses()).put("hasWallet",vault.hasWallet()).put("watchOnly","1".equals(vault.read("watchOnly")))
            .put("owner",vault.read("owner")).put("pulse",Pulse.status(app,vault)).put("nodes",nodes.list());
        case "checkNode":
            if (lab) throw new Warning("此操作未开放");
            return checkNode(nodes.selected());
        case "heartbeatNode":
            synchronized (nodes) {
                String action = data.getString("action");
                String url = data.optString("url","");
                if ("custom".equals(action)) {
                    if (lab) throw new Warning("此操作未开放");
                    url = HeartbeatNodes.origin(url);
                    checkNode(url);
                }
                return nodes.change(action, url);
            }
        case "language":
            String lang=data.getString("language");
            if(!"system".equals(lang) && !"en".equals(lang) && !"zh".equals(lang)) throw new IllegalArgumentException();
            if(!app.getSharedPreferences("ui",0).edit().putString("language",lang).commit())
                throw new Warning("无法保存语言设置，请重试");
            return UiText.language(app);
        case "copyMediaTarget":
            String target=MediaInbox.target(app);
            if(target.isEmpty())throw new Warning("无法获取本机标识");
            app.getSystemService(android.content.ClipboardManager.class)
                .setPrimaryClip(android.content.ClipData.newPlainText("Receiver",target));
            return true;
        case "deviceKey": return Identity.existingPublicKey();
        case "copyContact":
            String contact=data.getString("contact");
            if (!contact.matches("@?[A-Za-z][A-Za-z0-9_-]{4,31}|[+]?[0-9][0-9 ()-]{4,22}[0-9]")) throw new Warning("操作失败，请核对输入或重试");
            app.getSystemService(android.content.ClipboardManager.class)
                .setPrimaryClip(android.content.ClipData.newPlainText("Contact",contact));
            return true;
        case "copyPublicKey":
            String pubText=data.getString("key");
            if(!pubText.matches("PUB_K1_[1-9A-HJ-NP-Za-km-z]{50}|[1-9A-HJ-NP-Za-km-z]{44,45}|[0-9a-f]{128}"))
                throw new Warning("公钥格式有误");
            app.getSystemService(android.content.ClipboardManager.class)
                .setPrimaryClip(android.content.ClipData.newPlainText("NNI",pubText));
            return true;
        case "relayEnable":
            if(lab)throw new Warning("此操作未开放");
            synchronized(relay) {
                JSONObject usage=relay.quota(true);
                return new JSONObject().put("usage",usage).put("settings",publicSettings());
            }
        case "relayQuota": return relay.quota(false);
        case "relayDisable":
            synchronized(relay) {relay.disable();return publicSettings();}
        case "settings": synchronized(relay) {return update(data);}
        case "chat": return chat(data);
        case "history": vault.write("history",data.getJSONArray("items").toString()); return true;
        case "watch":
            synchronized(this){
                String pub=data.getString("pub");
                if (data.optBoolean("watchOnly",true)) {
                    vault.write("watchOnly","1");
                    vault.write("address",pub);
                } else vault.selectWallet(pub);
            }
            return true;
        case "pulse": return Pulse.status(app,vault);
        case "stop":
            vault.write("enabled","0");
            app.stopService(new Intent(app,Pulse.class));
            return true;
        case "start":
            if (vault.boundOwner().isEmpty()) throw new Warning("请先绑定手机账户");
            vault.write("enabled","1");
            app.startForegroundService(new Intent(app,Pulse.class));
            return true;
        case "bind":
            synchronized (this) {
                String owner=vault.read("owner");
                if (owner.isEmpty()) throw new Warning("请先创建账户");
                if (!vault.read("bound").isEmpty()) throw new Warning("账户与设备不匹配");
                checkPostingOwner(owner);
                Identity chip=new Identity(app);
                String enrollment=HeartbeatNodes.SECOND.equals(nodes.selected()) ? HeartbeatNodes.SECOND :
                    (lab ? HeartbeatNodes.LAB : HeartbeatNodes.FIRST);
                JSONObject t=nniAt(enrollment,"join/request",chip.claim().put("client_user_key","agent-nni-control")
                    .put("asset_owner_pubkey",owner).put("replace_existing_owner",false));
                chip.checkBind(t,owner);
                JSONObject v = new JSONObject().put("task_id",t.getString("task_id"))
                    .put("signature",chip.sign(t.getString("challenge")));
                if (t.optBoolean("owner_signature_required")) {
                    v.put("owner_signature",Identity.ownerSign(localWalletSecret(false), t.getString("challenge")));
                }
                if(!lab) PhoneProof.attach(app,"heartbeat",chip.pub,t,v);
                JSONObject result=nniAt(enrollment,"join/verify",v);
                if(!result.getBoolean("joined") || !result.getString("device_pubkey").equals(chip.pub) ||
                   !result.getString("asset_owner_pubkey").equals(owner)) throw new Warning("未能核实绑定结果");
                vault.write("bound",owner);
                return true;
            }
        case "nniRead": return new NniReader(this, app, vault).read(data,lab);
        case "market": return nni("bancor/market",null);
        case "candles": return nni(NniReader.candlePath(data),null);
        case "balance":
            String pub=data.getString("pub");
            if (!pub.matches("[1-9A-HJ-NP-Za-km-z]{48,52}")) throw new Warning("地址格式有误");
            return nni("explorer/addresses/"+pub+"?per_page=20",null);
        case "c2cList": return nni("assets/c2c/list",data);
        case "c2cDetail": return nni("assets/c2c/detail",data);
        case "c2cSellable":
            checkPostingOwner(data.getString("owner"));
            return nni("assets/c2c/sellable",data);
        case "c2cPublish":
        case "c2cWithdraw":
            checkPostingOwner(new JSONObject(data.getString("payload")).getString("owner"));
            return nni("c2cPublish".equals(op) ? "assets/c2c/publish" : "assets/c2c/withdraw",data);
        case "quote": return nni("bancor/quote",data);
        case "trade": return nni("bancor/trade/request",data);
        case "transfer": return nni("assets/transfer/request",data);
        case "confirmTrade": return nni("bancor/trade/verify",data);
        case "confirmTransfer": return nni("assets/transfer/verify",data);
        default: throw new Warning("此操作未开放");
        }
    }
}
