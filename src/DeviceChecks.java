package one.matrixai.mobile;

import android.graphics.*;
import android.media.*;
import android.os.*;
import android.view.*;
import android.webkit.*;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.bouncycastle.util.encoders.Hex;
import org.json.*;

/** Nine bounded diagnostics. No remote URLs, page code, device screen captures or file selectors. */
final class DeviceChecks {
    private final Main host;
    private final Client client;
    DeviceChecks(Main host,Client client){this.host=host;this.client=client;}
    private void active()throws InterruptedIOException{
        if(!host.foreground() || Thread.currentThread().isInterrupted())throw new InterruptedIOException();
    }
    private static long now(){return SystemClock.elapsedRealtime();}
    private void page(String name,JSONObject metrics,JSONObject view)throws Exception{
        CompletableFuture<Void> done=new CompletableFuture<>();
        boolean zh=!"en".equals(UiText.language(host));
        String html;
        try(InputStream in=host.getAssets().open("check.html");ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[4096];
            for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
            html=out.toString("UTF-8");
        }
        WebView[] slot=new WebView[1];
        host.runOnUiThread(()->{
            if(!host.foreground()){done.cancel(false);return;}
            try{
                WebView w=slot[0]=new WebView(host);
                w.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                w.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
                w.setLayerType(View.LAYER_TYPE_SOFTWARE,null);
                w.getSettings().setJavaScriptEnabled(true);
                w.getSettings().setBlockNetworkLoads(true);
                w.getSettings().setAllowContentAccess(false);
                w.getSettings().setAllowFileAccess(false);
                host.addCheckView(w);
                w.setWebViewClient(new WebViewClient(){
                    boolean called;
                    @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                        done.completeExceptionally(new IOException());
                        if(slot[0]==view){
                            slot[0]=null;
                            if(view.getParent() instanceof ViewGroup)((ViewGroup)view.getParent()).removeView(view);
                            view.destroy();
                        }
                        return true;
                    }
                    @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
                    @Override public void onPageFinished(WebView v,String url){
                        if(called||done.isDone())return;
                        called=true;
                        w.postDelayed(()->{
                            if(done.isDone())return;
                            w.evaluateJavascript("run("+JSONObject.quote(name)+","+zh+")",value->{
                                if(done.isDone())return;
                                try{
                                    JSONArray data=new JSONArray(value);
                                    metrics.put("width",data.getInt(0)).put("height",data.getInt(1))
                                        .put("scroll",data.getInt(2)).put("overflow",data.getInt(3));
                                    if("interact".equals(name))metrics.put("form",data.getInt(4));
                                    if(data.getInt(0)<=0 || data.getInt(2)<=0 || data.getInt(3)!=0 ||
                                        ("interact".equals(name) && data.getInt(4)!=1))throw new IOException();
                                    w.postDelayed(()->{
                                        if(done.isDone())return;
                                        try{
                                            int width=w.getWidth(),height=w.getHeight();
                                            float scale=Math.min(1f,680f/Math.max(width,height));
                                            Bitmap b=Bitmap.createBitmap((int)(width*scale),(int)(height*scale),Bitmap.Config.ARGB_8888);
                                            Canvas canvas=new Canvas(b);
                                            canvas.scale(scale,scale);w.draw(canvas);
                                            ByteArrayOutputStream png=new ByteArrayOutputStream();
                                            b.compress(Bitmap.CompressFormat.PNG,100,png);b.recycle();
                                            view.put("preview",android.util.Base64.encodeToString(png.toByteArray(),android.util.Base64.NO_WRAP));
                                            done.complete(null);
                                        }catch(Exception ex){done.completeExceptionally(ex);}
                                    },260);
                                }catch(Exception ex){done.completeExceptionally(ex);}
                            });
                        },300);
                    }
                });
                w.loadDataWithBaseURL("https://check.invalid/",html,"text/html","UTF-8",null);
            }catch(Exception ex){done.completeExceptionally(ex);}
        });
        try{done.get(8,TimeUnit.SECONDS);}
        finally{
            done.cancel(false);
            host.runOnUiThread(()->{
                WebView w=slot[0];
                if(w==null)return;
                if(w.getParent() instanceof ViewGroup)((ViewGroup)w.getParent()).removeView(w);
                w.destroy();
            });
        }
    }
    private File sample(JSONObject metrics)throws Exception{
        URI uri=URI.create("https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4");
        File f=File.createTempFile("sample-",".mp4",host.getCacheDir());
        HttpsURLConnection c=(HttpsURLConnection)uri.toURL().openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setConnectTimeout(5000);c.setReadTimeout(6000);
            c.setRequestProperty("Accept-Encoding","identity");
            long start=now();
            if(c.getResponseCode()!=200 || c.getContentLengthLong()>2_000_000)throw new IOException();
            metrics.put("headers_ms",now()-start);
            MessageDigest hash=MessageDigest.getInstance("SHA-256");
            try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(f)){
                byte[] bytes=new byte[32768];int total=0;
                for(int n;(n=in.read(bytes))!=-1;){
                    active();
                    if((total+=n)>2_000_000 || now()-start>14000)throw new IOException();
                    hash.update(bytes,0,n);out.write(bytes,0,n);
                }
            }
            long ms=Math.max(1,now()-start);
            if(!Hex.toHexString(hash.digest()).equals("0cd83d944a6ca7822b4a8306cecc60a36e859b041f6702c6a1ad9ead78924451"))throw new IOException();
            metrics.put("bytes",f.length()).put("load_ms",ms).put("kbps",8*f.length()/ms);
            return f;
        }catch(Exception e){f.delete();throw e;}finally{c.disconnect();}
    }
    private void playback(File file,JSONObject metrics)throws Exception{
        SurfaceTexture texture=new SurfaceTexture(false);
        Surface surface=new Surface(texture);
        MediaPlayer player=new MediaPlayer();
        CountDownLatch frame=new CountDownLatch(1);
        long[] timing={0,0,0};
        try{
            player.setVolume(0,0);
            player.setSurface(surface);
            player.setDataSource(file.getPath());
            player.setOnInfoListener((p,what,extra)->{
                if(what==MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START)frame.countDown();
                if(what==MediaPlayer.MEDIA_INFO_BUFFERING_START)timing[1]++;
                return false;
            });
            player.setOnErrorListener((p,what,extra)->{timing[2]=1;frame.countDown();return true;});
            long start=now();
            player.prepare();player.start();
            if(!frame.await(4,TimeUnit.SECONDS)||timing[2]!=0)throw new IOException();
            metrics.put("first_frame_ms",now()-start);
            int previous=player.getCurrentPosition();
            for(int i=0;i<5 && player.isPlaying();i++){
                Thread.sleep(400);active();
                int current=player.getCurrentPosition();
                if(current==previous && player.isPlaying())timing[0]++;
                previous=current;
            }
            metrics.put("stalls",timing[0]+timing[1]).put("played_ms",previous);
            if(timing[2]!=0 || previous<800)throw new IOException();
        }finally{player.release();surface.release();texture.release();}
    }
    void run(String name,JSONObject metrics,JSONObject view)throws Exception{
        active();
        switch(name){
        case "browse":case "layout":case "interact":
            page(name,metrics,view);break;
        case "network":case "availability":{
            int passed=0,count="network".equals(name)?3:2;
            long sum=0;
            for(int i=0;i<count;i++){
                active();
                try{
                    long ms=client.checkNode(i==1 && count==2?HeartbeatNodes.SECOND:HeartbeatNodes.FIRST);
                    sum+=ms;passed++;
                    if(count==2)metrics.put(i==0?"primary_ms":"secondary_ms",ms);
                }catch(Exception e){if(e instanceof InterruptedIOException && Thread.currentThread().isInterrupted())throw e;}
            }
            metrics.put("success_pct",100*passed/count).put("attempts",count);
            if(passed>0)metrics.put("mean_ms",sum/passed);
            if(passed!=count)throw new IOException();
            break;
        }
        case "cdn":case "playback":case "media":{
            File file=sample(metrics);
            try{
                if("playback".equals(name))playback(file,metrics);
                if("media".equals(name)){
                    MediaExtractor extractor=new MediaExtractor();
                    try{
                        extractor.setDataSource(file.getPath());
                        int tracks=extractor.getTrackCount();
                        if(tracks<1)throw new IOException();
                        metrics.put("tracks",tracks);
                    }finally{extractor.release();}
                }
            }finally{file.delete();}
            break;
        }
        case "ai": new LocalInference(host).selfTest(metrics);break;
        default:throw new SecurityException();
        }
        active();
    }
}
