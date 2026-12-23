package one.matrixai.mobile;

import android.content.Context;
import android.graphics.*;
import android.net.Uri;
import java.io.*;
import java.nio.*;
import java.util.*;
import java.util.zip.*;
import org.json.JSONObject;
import com.googlecode.tesseract.android.TessBaseAPI;
import org.tensorflow.lite.Interpreter;
import org.vosk.Model;
import org.vosk.Recognizer;

/** Only the local document picker may supply input. A coordinator can test bundled examples only. */
final class LocalInference {
    private final Context app;
    private final File root;
    LocalInference(Context app){
        this.app=app;
        root=new File(app.getNoBackupFilesDir(),"inference-v1");
    }
    private void copy(InputStream stream,File output)throws Exception{
        File parent=output.getParentFile();
        if(!parent.isDirectory() && !parent.mkdirs())throw new IOException();
        File temp=File.createTempFile("install",".part",parent);
        try{
            try(OutputStream out=new FileOutputStream(temp)){
                byte[] buffer=new byte[65536];
                for(int n;(n=stream.read(buffer))!=-1;)out.write(buffer,0,n);
            }
            if(!temp.renameTo(output))throw new IOException();
        }finally{temp.delete();}
    }
    private String read(Bitmap image)throws Exception{
        for(String lang:new String[]{"eng","chi_sim"}){
            File target=new File(root,"tessdata/"+lang+".traineddata");
            if(!target.isFile())try(InputStream in=app.getAssets().open(lang+".traineddata")){copy(in,target);}
        }
        TessBaseAPI api=new TessBaseAPI();
        try{
            if(!api.init(root.getAbsolutePath(),"eng+chi_sim"))throw new IOException();
            api.setPageSegMode(TessBaseAPI.PageSegMode.PSM_AUTO);
            api.setImage(image);
            String text=api.getUTF8Text().trim();
            return text.substring(0,Math.min(20000,text.length()));
        }finally{api.recycle();}
    }
    private String label(Bitmap input)throws Exception{
        byte[] bytes;
        try(InputStream in=app.getAssets().open("image.tflite");ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[32768];
            for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
            bytes=out.toByteArray();
        }
        List<String> labels=new ArrayList<>();
        try(BufferedReader in=new BufferedReader(new InputStreamReader(app.getAssets().open("labels.txt"),"UTF-8"))){
            for(String s;(s=in.readLine())!=null;)labels.add(s);
        }
        ByteBuffer model=ByteBuffer.allocateDirect(bytes.length).order(ByteOrder.nativeOrder());
        model.put(bytes); model.rewind();
        try(Interpreter engine=new Interpreter(model,new Interpreter.Options().setNumThreads(2))){
            int side=224, len=engine.getOutputTensor(0).numElements();
            if(labels.size()!=len || engine.getInputTensor(0).numBytes()!=side*side*3)throw new IOException();
            Bitmap scaled=Bitmap.createScaledBitmap(input,side,side,true);
            int[] rgb=new int[side*side];
            scaled.getPixels(rgb,0,side,0,0,side,side);
            if(scaled!=input)scaled.recycle();
            ByteBuffer tensor=ByteBuffer.allocateDirect(side*side*3).order(ByteOrder.nativeOrder());
            for(int pixel:rgb)tensor.put((byte)(pixel>>16)).put((byte)(pixel>>8)).put((byte)pixel);
            tensor.rewind();
            byte[][] scores=new byte[1][len];
            engine.run(tensor,scores);
            List<Integer> order=new ArrayList<>();
            for(int i=1;i<len;i++)order.add(i);
            order.sort((a,b)->(scores[0][b]&255)-(scores[0][a]&255));
            StringBuilder text=new StringBuilder();
            for(int i:order.subList(0,3))text.append(labels.get(i)).append("  ")
                .append(Math.round(100f*(scores[0][i]&255)/256)).append("%\n");
            return text.toString().trim();
        }
    }
    private File speechModel(String language)throws Exception{
        File directory=new File(root,language);
        File ready=new File(directory,"complete");
        if(!ready.exists()){
            try(ZipInputStream zip=new ZipInputStream(app.getAssets().open("small-"+language+".zip"))){
                for(ZipEntry e;(e=zip.getNextEntry())!=null;){
                    if(e.isDirectory())continue;
                    File out=new File(directory,e.getName().substring(e.getName().indexOf('/')+1));
                    if(!out.getCanonicalPath().startsWith(directory.getCanonicalPath()+File.separator))throw new IOException();
                    copy(zip,out);
                }
            }
            if(!new File(directory,"am/final.mdl").isFile() || !ready.createNewFile())throw new IOException();
        }
        return directory;
    }
    private String transcribe(InputStream input,String language)throws Exception{
        DataInputStream in=new DataInputStream(new BufferedInputStream(input));
        if(in.readInt()!=0x52494646)throw new IOException();
        in.readInt();
        if(in.readInt()!=0x57415645)throw new IOException();
        int size=0;
        boolean valid=false;
        for(int i=0;i<32;i++){
            int tag=in.readInt(),n=Integer.reverseBytes(in.readInt());
            if(n<0 || n>9_600_000)throw new IOException();
            if(tag==0x64617461){size=n;break;}
            if(n>65536)throw new IOException();
            if(tag==0x666d7420){
                if(n<16)throw new IOException();
                valid=Short.reverseBytes(in.readShort())==1;
                valid&=Short.reverseBytes(in.readShort())==1;
                valid&=Integer.reverseBytes(in.readInt())==16000;
                in.readInt();in.readShort();
                valid&=Short.reverseBytes(in.readShort())==16;
                n-=16;
            }
            in.readFully(new byte[n+(n&1)]);
        }
        if(!valid || size<2 || size%2!=0)throw new IOException();
        StringBuilder result=new StringBuilder();
        try(Model model=new Model(speechModel(language).getAbsolutePath());Recognizer decoder=new Recognizer(model,16000)){
            byte[] buf=new byte[8000];
            while(size>0){
                if(Thread.interrupted())throw new InterruptedIOException();
                int n=Math.min(size,buf.length);
                in.readFully(buf,0,n);size-=n;
                if(decoder.acceptWaveForm(buf,n))result.append(new JSONObject(decoder.getResult()).optString("text")).append(' ');
            }
            return result.append(new JSONObject(decoder.getFinalResult()).optString("text")).toString().trim();
        }
    }
    String document(String name,Uri file)throws Exception{
        if(!"content".equals(file.getScheme()))throw new IOException();
        if(name.startsWith("speech_")){
            try(InputStream stream=app.getContentResolver().openInputStream(file)){
                return transcribe(stream,"speech_en".equals(name)?"en":"cn");
            }
        }
        ImageDecoder.Source src=ImageDecoder.createSource(app.getContentResolver(),file);
        Bitmap image=ImageDecoder.decodeBitmap(src,(decoder,info,source)->{
            int dim=Math.max(info.getSize().getWidth(),info.getSize().getHeight());
            decoder.setTargetSampleSize(Math.max(1,(dim+2047)/2048));
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        });
        try{return "ocr".equals(name)?read(image):label(image);}finally{image.recycle();}
    }
    void selfTest(JSONObject metrics)throws Exception{
        Bitmap image=Bitmap.createBitmap(820,260,Bitmap.Config.ARGB_8888);
        try{
            Canvas canvas=new Canvas(image);
            canvas.drawColor(Color.WHITE);
            Paint text=new Paint(Paint.ANTI_ALIAS_FLAG);text.setColor(Color.BLACK);text.setTextSize(83);
            canvas.drawText("TEST 12345",62,152,text);
            metrics.put("ocr",read(image).contains("12345")?1:0);
            metrics.put("classifier",label(image).isEmpty()?0:1);
            // Silence exercises the recognizer without recording sound or opening a user document.
            String lang="en".equals(UiText.language(app))?"en":"cn";
            try(Model model=new Model(speechModel(lang).getAbsolutePath());Recognizer decoder=new Recognizer(model,16000)){
                decoder.acceptWaveForm(new byte[8000],8000);
                metrics.put("speech",new JSONObject(decoder.getFinalResult()).has("text")?1:0);
            }
            if(metrics.optInt("ocr")*metrics.optInt("classifier")*metrics.optInt("speech")==0)throw new IOException();
        }finally{image.recycle();}
    }
}
