package one.matrixai.mobile;

import android.app.Activity;
import android.os.Bundle;
import java.security.SecureRandom;
import org.json.JSONObject;

class Client { static class Warning extends Exception { Warning(String s){super(s);} } }

// Isolated test package. No network, wallet, input from intents, or external storage.
public class Probe extends Activity {
    private final SecureRandom random=new SecureRandom();
    String fresh(int length) {
        StringBuilder b=new StringBuilder();
        while (b.length()<length) b.append("0123456789abcdef".charAt(random.nextInt(16)));
        return b.toString();
    }
    JSONObject run(String purpose,String pub,String nonce) throws Exception {
        String task=fresh(64);
        JSONObject data=new JSONObject();
        PhoneProof.attach(this,purpose,pub,new JSONObject().put("android_nonce",nonce).put("challenge",task),data);
        return new JSONObject().put("purpose",purpose).put("device_pubkey",pub).put("nonce",nonce)
            .put("challenge",task).put("proof",data.getJSONObject("android_proof"));
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        new Thread(()->{
            JSONObject out=new JSONObject();
            String pub=fresh(128);
            try {
                for (String p:new String[]{"llm","heartbeat"}) {
                    String nonce=fresh(64);
                    try {
                        out.put(p,run(p,pub,nonce));
                        out.put(p+"_reuse",run(p,pub,nonce));
                    } catch(Exception e) { out.put(p+"_error",e instanceof Client.Warning?e.getMessage():e.getClass().getSimpleName()); }
                }
                try(java.io.FileOutputStream stream=openFileOutput("results",MODE_PRIVATE)){
                    stream.write(out.toString().getBytes("UTF-8"));
                }
            } catch(Exception ignored) {}
            runOnUiThread(this::finish);
        }).start();
    }
}
