package one.matrixai.mobile;

import android.app.Activity;
import mobile.location.MeetupArea;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class Main extends Activity {
    private final ExecutorService pool = Executors.newFixedThreadPool(3);
    private WebView web;
    private MeetupArea meetupArea;
    private void areaResult(int id,JSONObject area){
        if(isFinishing() || isDestroyed())return;
        String reply="{\"value\":"+area.toString()+"}";
        web.evaluateJavascript("receive("+id+","+JSONObject.quote(reply)+")",null);
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(request,permissions,grants);
        if(request==MeetupArea.PERMISSION_REQUEST)meetupArea.permissionResult();
    }
    private CheckSession checks;
    private int fileRequest=-1;
    private String fileAction;
    private final ExecutorService inference=Executors.newSingleThreadExecutor();
    void addCheckView(WebView check){
        android.view.ViewGroup parent=(android.view.ViewGroup)web.getParent();
        parent.addView(check,0,new android.view.ViewGroup.LayoutParams(web.getWidth(),web.getHeight()));
    }
    void checkProgress(String name){
        if(!isDestroyed())web.evaluateJavascript("if(window.checkProgress)checkProgress("+JSONObject.quote(name)+")",null);
    }
    private void finishFile(int id,String status,String text){
        String json="{\"value\":{\"status\":"+JSONObject.quote(status)+",\"text\":"+JSONObject.quote(text)+"}}";
        runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript("receive("+id+","+JSONObject.quote(json)+")",null);});
    }
    private void chooseFile(int id,String action){
        if(!foreground() || fileRequest!=-1){finishFile(id,"cancelled","");return;}
        fileRequest=id;fileAction=action;
        android.content.Intent intent=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(android.content.Intent.CATEGORY_OPENABLE)
            .putExtra(android.content.Intent.EXTRA_LOCAL_ONLY,true)
            .setType(action.startsWith("speech_")?"audio/*":"image/*");
        try{startActivityForResult(intent,905);}
        catch(RuntimeException e){fileRequest=-1;finishFile(id,"failed","");}
    }
    private boolean unlockPending;
    private int pendingId;
    private void unlockResult(boolean success) {
        unlockPending=false;
        String secret="";
        if (success) {
            try { secret=new JSONObject(new Vault(this).read("wallet")).getString("secret"); }
            catch(Exception ignored) { success=false; }
        }
        String result=success ? "{\"value\":"+JSONObject.quote(secret)+"}" :
            "{\"error\":"+JSONObject.quote(UiText.t(this,"需要通过手机锁屏验证，请先设置解锁密码"))+"}";
        web.evaluateJavascript("receive("+pendingId+","+JSONObject.quote(result)+")",null);
    }
    @Override protected void onActivityResult(int req,int result,android.content.Intent data) {
        super.onActivityResult(req,result,data);
        if(req==902 && unlockPending) unlockResult(result==RESULT_OK);
        if(req==905 && fileRequest!=-1){
            int id=fileRequest;fileRequest=-1;
            String action=fileAction;
            android.net.Uri uri=data==null?null:data.getData();
            if(result!=RESULT_OK || uri==null){finishFile(id,"cancelled","");return;}
            inference.execute(()->{
                try{
                    String text=new LocalInference(getApplicationContext()).document(action,uri);
                    finishFile(id,text.isEmpty()?"empty":"ok",text);
                }catch(Exception|LinkageError ex){finishFile(id,"failed","");}
            });
        }
    }
    private Client client;
    private final MediaInbox inbox=new MediaInbox(this);
    boolean foreground(){return visible && !isFinishing() && !isDestroyed();}
    void mediaProgress(String site,int index,int total){
        if(!isDestroyed())web.evaluateJavascript("if(window.mediaProgress)mediaProgress("+
            JSONObject.quote(site)+","+index+","+total+")",null);
    }
    private static final String ORIGIN = "https://appassets.androidplatform.net/";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        client = new Client(getApplicationContext(), new Vault(this), getPackageName().endsWith(".lab"),
            getApplicationInfo().loadLabel(getPackageManager()).toString());
        web = new WebView(this);
        meetupArea=new MeetupArea(this,pool,this::areaResult);
        checks=new CheckSession(this,client);
        android.widget.FrameLayout frame=new android.widget.FrameLayout(this);
        frame.addView(web);
        setContentView(frame);
        new Appearance(this).apply(getWindow(), web);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((v,i) -> {
                android.graphics.Insets b = i.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.ime() | android.view.WindowInsets.Type.displayCutout());
                v.setPadding(b.left, b.top, b.right, b.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        web.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                for (String name : new String[]{"index.html","app.css","main.js"}) {
                    if (!u.equals(ORIGIN + name) || r.isForMainFrame() != name.equals("index.html")) continue;
                    String mime = name.endsWith("js") ? "application/javascript" :
                        name.endsWith("css") ? "text/css" : "text/html";
                    try { return new WebResourceResponse(mime, "UTF-8", getAssets().open(name)); }
                    catch (Exception ignored) { break; }
                }
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        web.addJavascriptInterface(new Bridge(), "Host");
        web.loadUrl(ORIGIN + "index.html");
        if(state==null)inbox.receive(getIntent());
    }
    @Override protected void onNewIntent(android.content.Intent intent){
        super.onNewIntent(intent);
        inbox.receive(intent);
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(focused)inbox.startPending();
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        new Appearance(this).apply(getWindow(), web);
        web.evaluateJavascript("if(window.refreshAppearance)refreshAppearance()",null);
    }

    private final class Bridge {
        @JavascriptInterface public String localMediaHost(String message) {
            return LocalShare.inspect(message);
        }
        @JavascriptInterface public void receiveMedia() {
            runOnUiThread(()->{if(foreground())inbox.paste();});
        }
        @JavascriptInterface public void mediaReady(){runOnUiThread(inbox::ready);}
        @JavascriptInterface public void stopAdminMedia(){runOnUiThread(inbox::stop);}
        @JavascriptInterface public void cancelMeetupArea(){runOnUiThread(meetupArea::cancel);}
        @JavascriptInterface public void stopCheck(){checks.stop();}
        @JavascriptInterface public String appearance() throws org.json.JSONException {
            return new Appearance(Main.this).json();
        }
        @JavascriptInterface public void setAppearance(String palette, String mode) {
            if (Appearance.save(Main.this, palette, mode)) runOnUiThread(() -> {
                if (!isDestroyed()) new Appearance(Main.this).apply(getWindow(), web);
            });
        }
        @JavascriptInterface public void request(int id, String op, String raw) {
            if (raw == null || raw.length() > 1000000 || isFinishing()) return;
            if ("installUpdate".equals(op)) {
                pool.execute(() -> {
                    try {
                        if (getPackageName().endsWith(".lab")) throw new SecurityException();
                        String sha = UpdateDownload.verified(Main.this, new JSONObject(raw).getString("version"));
                        runOnUiThread(() -> {
                            if (!foreground()) { finishFile(id, "failed", ""); return; }
                            try {
                                boolean allowed = getPackageManager().canRequestPackageInstalls();
                                android.content.Intent intent = allowed
                                    ? new android.content.Intent(android.content.Intent.ACTION_VIEW)
                                        .setDataAndType(UpdateProvider.uri(Main.this, sha), UpdateProvider.TYPE)
                                        .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                    : new android.content.Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                        android.net.Uri.parse("package:" + getPackageName()));
                                startActivity(intent);
                                finishFile(id, allowed ? "opened" : "settings", "");
                            } catch (RuntimeException e) { finishFile(id, "failed", ""); }
                        });
                    } catch (Exception ex) { finishFile(id, "failed", ""); }
                });
                return;
            }
            if(op.matches("ocr|label|speech_cn|speech_en")){
                runOnUiThread(()->chooseFile(id,op));return;
            }
            if ("meetupArea".equals(op)) {
                runOnUiThread(()->meetupArea.request(id,"zh".equals(UiText.language(Main.this))));
                return;
            }
            if ("unlock".equals(op)) {
                runOnUiThread(() -> {
                    if (unlockPending) return;
                    pendingId=id;
                    unlockPending=true;
                    try {
                        android.content.Intent i = getSystemService(android.app.KeyguardManager.class)
                            .createConfirmDeviceCredentialIntent(UiText.t(Main.this,"验证手机身份"),UiText.t(Main.this,"解锁本机资产账户"));
                        if(i==null) {unlockResult(false); return;}
                        startActivityForResult(i,902);
                    } catch(Exception ex) { unlockResult(false); }
                });
                return;
            }
            pool.execute(() -> {
                JSONObject reply = new JSONObject();
                try {
                    if("check".equals(op))reply.put("value",checks.run(new JSONObject(raw).getString("name")));
                    else if("checkHistory".equals(op))reply.put("value",checks.history());
                    else reply.put("value", client.call(op, new JSONObject(raw)));
                } catch (Exception ex) {
                    try {
                        if (ex instanceof Client.Exhausted) reply.put("error_code","daily_quota");
                        if (ex instanceof Client.SellBalanceChanged) reply.put("error_code","c2c_balance_changed");
                        reply.put("error", UiText.t(Main.this, ex instanceof Client.Warning ? ex.getMessage() :
                         (ex instanceof java.io.IOException ? "连接失败，请检查网络后重试" : "操作失败，请核对输入或重试"))); }
                    catch (Exception ignored) { return; }
                }
                String js = "receive(" + id + "," + JSONObject.quote(reply.toString()) + ")";
                runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
            });
        }
        @JavascriptInterface public void openRelease() { openUpdatePage(false); }
        @JavascriptInterface public void openWebsite() { openUpdatePage(true); }
        private void openUpdatePage(boolean website) {
            runOnUiThread(() -> {
                if (!foreground() || getPackageName().endsWith(".lab")) return;
                try {
                    startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,
                        android.net.Uri.parse(website ? Updates.website(Main.this) : Updates.page(Main.this))));
                } catch (android.content.ActivityNotFoundException | SecurityException ex) {
                    android.widget.Toast.makeText(Main.this, UiText.t(Main.this, "无法打开发布页，请检查浏览器"),
                        android.widget.Toast.LENGTH_SHORT).show();
                }
            });
        }
        @JavascriptInterface public boolean needsAlerts() {
            return android.os.Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        @JavascriptInterface public void alerts() {
            if (needsAlerts()) runOnUiThread(() -> requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},721));
        }
        @JavascriptInterface public void protect(boolean value) {
            runOnUiThread(() -> {
                int flag = WindowManager.LayoutParams.FLAG_SECURE;
                if (value) getWindow().addFlags(flag);
                else getWindow().clearFlags(flag);
            });
        }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("typeof handleBack==='function' && handleBack()", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }
    private volatile boolean visible;
    @Override protected void onResume() {
        visible=true;
        super.onResume();
        meetupArea.resume();
        inbox.startPending();
        // Some devices keep the WebView alive while the user changes the system language.
        web.evaluateJavascript("if(window.refreshSystemLanguage)refreshSystemLanguage("
            + JSONObject.quote(UiText.language(this)) + ");if(window.resumeAssets)resumeAssets();"
            + "if(window.resumeUpdates)resumeUpdates()",null);
        if (Pulse.active) return;
        // A package update stops services. Only resume a previously opted-in account.
        pool.execute(() -> {
            try {
                Vault v=new Vault(this);
                String owner=v.read("owner");
                if (owner.isEmpty() || !owner.equals(v.read("bound")) || !"1".equals(v.read("enabled"))) return;
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed() && !Pulse.active && visible) {
                        try {startForegroundService(new android.content.Intent(this,Pulse.class));}
                        catch (RuntimeException ignored) { /* Keep the manual start button available. */ }
                    }
                });
            } catch (Exception ignored) { /* A locked or unavailable vault must not enable a service. */ }
        });
    }
    @Override protected void onPause() {
        visible=false;
        meetupArea.pause();
        web.evaluateJavascript("if(window.lockPrivate)lockPrivate()", null);
        super.onPause();
    }
    @Override protected void onStop(){
        meetupArea.cancel();
        checks.stop();
        inbox.stop();
        super.onStop();
    }
    @Override public void onDestroy() {
        checks.stop();
        meetupArea.cancel();
        inference.shutdownNow();
        inbox.stop();
        client.stopLocalDownload();
        pool.shutdownNow();
        web.removeJavascriptInterface("Host");
        web.destroy();
        super.onDestroy();
    }
}
