package one.matrixai.mobile;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.graphics.BitmapFactory;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

/** One foreground, local-only transfer. No account headers, cookies or executable output. */
final class MediaTransfer {
    interface Progress { void update(int done,int count); }
    static final class Missing extends IOException {}
    static final class TooLarge extends IOException {}
    static final AtomicBoolean LOCAL_BUSY=new AtomicBoolean(), ADMIN_BUSY=new AtomicBoolean();
    static final String ADMIN_DIR=Environment.DIRECTORY_DOWNLOADS+"/AdminMedia/";
    private static final long BUDGET=MediaTask.TASK_MB*MediaTask.MB;
    private final Context app;
    private final URI share;
    private final MediaTask.Source source;
    private final String fileID=UUID.randomUUID().toString().replace("-","");
    private final Progress progress;
    private volatile boolean stopped;
    private final long deadline=SystemClock.elapsedRealtime()+300000;
    private long remaining=BUDGET;
    volatile int saved,total;
    long bytes;

    MediaTransfer(Context app,URI share,Progress progress) {
        this.app=app;this.share=share;this.source=MediaTask.Source.from(share);this.progress=progress;
    }
    void cancel(){ stopped=true; }
    long received(){return BUDGET-remaining;}
    boolean cancelled(){return stopped;}
    private void check() throws IOException {
        if(stopped || Thread.currentThread().isInterrupted() || SystemClock.elapsedRealtime()>deadline)
            throw new InterruptedIOException();
    }
    private HttpsURLConnection open(URI uri,boolean media) throws IOException {
        URI previous=null;
        for(int redirects=0;redirects<=5;redirects++){
            check();
            if(!source.accepts(uri,media) && !(media && previous!=null && source.deliveryEdge(previous,uri)))throw new IOException();
            if(!media)uri=source.page(uri);
            HttpsURLConnection c=(HttpsURLConnection)uri.toURL().openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            c.setUseCaches(false);
            c.setRequestProperty("Accept-Encoding","identity");
            c.setRequestProperty("Accept",media?"video/mp4,image/jpeg,image/png,image/webp":"text/html,application/xhtml+xml");
            boolean keep=false;
            try{
                int status=c.getResponseCode();
                if(status==200){keep=true;return c;}
                String destination=c.getHeaderField("Location");
                if(status<300 || status>399 || destination==null)throw new IOException();
                previous=uri;
                uri=uri.resolve(destination);
            }finally{if(!keep)c.disconnect();}
        }
        throw new IOException();
    }
    private void fetch(HttpsURLConnection c,OutputStream output,long limit) throws IOException {
        long size=c.getContentLengthLong();
        if(size>limit || size>remaining)throw new TooLarge();
        long n=0;
        try(InputStream input=c.getInputStream()){
            byte[] buf=new byte[32768];
            for(int r;(r=input.read(buf))>=0;){
                check();
                remaining-=r;
                n+=r;
                if(n>limit || remaining<0)throw new TooLarge();
                output.write(buf,0,r);
            }
        }
        if(n==0 || size>=0 && size!=n)throw new IOException();
    }
    private List<MediaPage.Item> resolve() throws Exception {
        if(source==MediaTask.Source.MDN)
            return Collections.singletonList(new MediaPage.Item(share,share.getPath().endsWith(".mp4")));
        HttpsURLConnection c=open(share,false);
        try{
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            fetch(c,bytes,4*MediaTask.MB);
            check();
            return new MediaPage(source,c.getURL().toURI()).parse(bytes.toString("UTF-8"));
        }finally{c.disconnect();}
    }
    private static String verify(File file,MediaPage.Item item) throws IOException {
        if(item.video){
            try(DataInputStream input=new DataInputStream(new FileInputStream(file))){
                input.readInt();
                if(input.readInt()!=0x66747970)throw new IOException();
            }
            MediaExtractor extractor=new MediaExtractor();
            try{
                extractor.setDataSource(file.getPath());
                for(int i=0;i<extractor.getTrackCount();i++){
                    MediaFormat fmt=extractor.getTrackFormat(i);
                    String mime=fmt.getString(MediaFormat.KEY_MIME);
                    if(mime!=null && mime.startsWith("video/") && fmt.getInteger(MediaFormat.KEY_WIDTH)>0 &&
                            fmt.getInteger(MediaFormat.KEY_HEIGHT)>0){
                        if(item.durationMs>0 && (!fmt.containsKey(MediaFormat.KEY_DURATION) ||
                            !item.matchesDuration(fmt.getLong(MediaFormat.KEY_DURATION)/1000)))continue;
                        extractor.selectTrack(i);
                        if(extractor.getSampleTime()>=0)return "video/mp4";
                    }
                }
            }finally{extractor.release();}
        }else{
            BitmapFactory.Options options=new BitmapFactory.Options();
            options.inJustDecodeBounds=true;
            BitmapFactory.decodeFile(file.getPath(),options);
            if(options.outWidth>0 && options.outHeight>0 && (long)options.outWidth*options.outHeight<=100_000_000 &&
               ("image/jpeg".equals(options.outMimeType) || "image/png".equals(options.outMimeType) || "image/webp".equals(options.outMimeType)))
                return options.outMimeType;
        }
        throw new IOException();
    }
    private void copy(File file,OutputStream out) throws IOException {
        if(out==null)throw new IOException();
        try(OutputStream dest=out;InputStream src=new FileInputStream(file)){
            byte[] buf=new byte[65536];
            for(int n;(n=src.read(buf))>=0;){
                check();
                dest.write(buf,0,n);
            }
        }
        check();
    }
    private void publish(File file,String mime,int index,boolean admin) throws IOException {
        boolean video=mime.startsWith("video/");
        String directory=video?Environment.DIRECTORY_MOVIES:Environment.DIRECTORY_PICTURES;
        String name="Media_"+fileID.substring(0,12)+String.format(Locale.ROOT,"_%02d.",index)
            + ("image/jpeg".equals(mime)?"jpg":mime.substring(mime.indexOf('/')+1));
        if(Build.VERSION.SDK_INT<29){
            File parent=app.getExternalFilesDir(admin?ADMIN_DIR:directory);
            if(parent==null)throw new IOException();
            File out=new File(parent,name);
            if(!out.createNewFile())throw new IOException();
            try{copy(file,new FileOutputStream(out));}
            catch(Exception ex){out.delete();throw ex;}
            return;
        }
        ContentResolver resolver=app.getContentResolver();
        ContentValues values=new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME,name);
        values.put(MediaStore.MediaColumns.MIME_TYPE,mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH,admin?ADMIN_DIR:directory+"/Media/");
        values.put(MediaStore.MediaColumns.IS_PENDING,1);
        Uri collection=admin?MediaStore.Downloads.EXTERNAL_CONTENT_URI:
            (video?MediaStore.Video.Media.EXTERNAL_CONTENT_URI:MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        Uri entry=resolver.insert(collection,values);
        if(entry==null)throw new IOException();
        boolean done=false;
        try{
            copy(file,resolver.openOutputStream(entry));
            values.clear();
            values.put(MediaStore.MediaColumns.IS_PENDING,0);
            if(resolver.update(entry,values,null,null)!=1)throw new IOException();
            done=true;
        }finally{if(!done)resolver.delete(entry,null,null);}
    }
    void run(boolean admin) throws Exception {
        MediaLog.begin(app,fileID,source.pages[0],admin);
        String outcome="failed";
        try{
            download(admin);
            outcome=saved==total?"saved":"partial";
        }catch(TooLarge e){
            outcome=saved>0?"partial":"tooLarge";
            throw e;
        }catch(Missing e){
            outcome="unavailable";
            throw e;
        }finally{
            MediaLog.finish(app,fileID,stopped?"stopped":outcome,saved,BUDGET-remaining);
        }
    }
    private void download(boolean admin) throws Exception {
        check();
        List<MediaPage.Item> items=resolve();
        if(items.isEmpty())throw new Missing();
        total=items.size();
        for(int i=0;i<total;i++){
            check();
            progress.update(i+1,total);
            File file=File.createTempFile("media-", ".part", app.getCacheDir());
            try{
                MediaPage.Item item=items.get(i);
                HttpsURLConnection c=open(item.url,true);
                try(FileOutputStream out=new FileOutputStream(file)){
                    fetch(c,out,MediaTask.fileLimit(item.video));
                }finally{c.disconnect();}
                check();
                String mime=verify(file,item);
                check();
                publish(file,mime,i+1,admin);
                bytes+=file.length();
                saved++;
            }catch(IOException | RuntimeException failure){
                check();
                if(remaining<=0 || total==1)throw failure;
            }finally{file.delete();}
        }
        if(saved==0)throw new IOException();
    }
}
