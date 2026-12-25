package one.matrixai.mobile;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.lang.reflect.*;
import java.util.concurrent.*;

/** SDKs can only come from the signed build. No dynamic downloads, app inventory or remote configuration. */
final class DeviceProviders {
    private static final String MI="com.xiaomi.security.xsof.MiSafetyDetect";
    private static final String HMS="com.huawei.hms.support.api.safetydetect.SafetyDetect";
    private final JSONObject ids;
    private final boolean mi, hms;

    DeviceProviders(Context app) {
        JSONObject config=new JSONObject();
        if(!app.getPackageName().endsWith(".lab")){
            try(InputStream in=app.getAssets().open("providers.json")){
                byte[] data=new byte[2049];int size=0;
                for(int n;size<data.length && (n=in.read(data,size,data.length-size))>0;)size+=n;
                if(size<=2048)config=new JSONObject(new String(data,0,size,StandardCharsets.UTF_8));
            }catch(Exception ignored){ /* standard builds use platform hardware only */ }
        }
        ids=config;
        mi=HardwarePlan.miFamily(Build.BRAND,Build.MANUFACTURER) && !ids.optString("miAppId").isEmpty()
            && !ids.optString("miClientKey").isEmpty() && bundled(MI);
        hms=!ids.optString("hmsAppId").isEmpty() && bundled(HMS);
    }

    private static boolean bundled(String name){
        try{Class.forName(name,false,DeviceProviders.class.getClassLoader());return true;}
        catch(ClassNotFoundException|LinkageError missing){return false;}
    }

    static boolean hasBox(Context app){
        return app.getPackageManager().hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE);
    }

    JSONObject description(Context app)throws Exception {
        return new JSONObject().put("model",Build.MODEL).put("android",Build.VERSION.RELEASE)
            .put("box",hasBox(app)).put("mi",mi).put("hms",hms);
    }

    private String xsof(Context app,byte[] nonce)throws Exception{
        Object client=Class.forName(MI).getMethod("getMiSafetyDetectClient",Context.class).invoke(null,app);
        if(client==null)return null;
        Class<?> api=Class.forName("com.xiaomi.security.xsof.safetydetect.MiSafetyDetectClient");
        api.getMethod("init",String.class,String.class).invoke(client,ids.getString("miAppId"),ids.getString("miClientKey"));
        for(Method method:api.getMethods()){
            if(!method.getName().equals("getTrustDeviceStatus") || method.getParameterCount()!=2 ||
                method.getParameterTypes()[0]!=String.class)continue;
            Class<?> listener=method.getParameterTypes()[1];
            CompletableFuture<String> future=new CompletableFuture<>();
            Object callback=Proxy.newProxyInstance(listener.getClassLoader(),new Class<?>[]{listener},(proxy,fn,args)->{
                switch(fn.getName()){
                case "hashCode": return System.identityHashCode(proxy);
                case "equals": return proxy==args[0];
                case "toString": return "DeviceStatusCallback";
                case "onComplete":
                    try{
                        Object r=args[0];
                        if(Boolean.TRUE.equals(r.getClass().getMethod("isSuccess").invoke(r)))
                            future.complete((String)r.getClass().getMethod("getTokenResult").invoke(r));
                        else future.completeExceptionally(new HardwarePlan.Missing());
                    }catch(Exception failure){future.completeExceptionally(new HardwarePlan.Missing());}
                }
                return null;
            });
            method.invoke(client,ProviderEvidence.hex(nonce),callback);
            return future.get(8,TimeUnit.SECONDS);
        }
        throw new HardwarePlan.Missing();
    }

    private String hms(Context app,byte[] nonce)throws Exception {
        Object client=Class.forName(HMS).getMethod("getClient",Context.class).invoke(null,app);
        Class<?> api=Class.forName(HMS+"Client");
        Object task=api.getMethod("sysIntegrity",byte[].class,String.class).invoke(client,nonce,ids.getString("hmsAppId"));
        Class<?> tasks=Class.forName("com.huawei.hmf.tasks.Tasks");
        Object result=tasks.getMethod("await",Class.forName("com.huawei.hmf.tasks.Task"),long.class,TimeUnit.class)
            .invoke(null,task,8L,TimeUnit.SECONDS);
        return (String)result.getClass().getMethod("getResult").invoke(result);
    }

    JSONObject attest(Context app,String purpose,String pub,String nonce,String task)throws Exception{
        for(String source:new String[]{"xsof","hms"}){
            boolean xiaomi=source.equals("xsof");
            if(xiaomi?!mi:!hms)continue;
            String binding=ProviderEvidence.binding(source,purpose,pub,nonce,task);
            byte[] request=ProviderEvidence.digest(binding);
            String token;
            try {token=xiaomi?xsof(app,request):hms(app,request);}
            catch(InterruptedException e){Thread.currentThread().interrupt();throw e;}
            catch(Exception|LinkageError unavailable){throw new HardwarePlan.Missing();}
            if(token==null && xiaomi)continue; // The local framework explicitly reported no SDK support.
            if(!pub.equals(Identity.existingPublicKey()))throw new SecurityException();
            Identity chip=new Identity(app);
            if(!pub.equals(chip.pub))throw new SecurityException();
            return ProviderEvidence.wrap(source,binding,token,chip::sign);
        }
        throw new HardwarePlan.Missing();
    }
}
