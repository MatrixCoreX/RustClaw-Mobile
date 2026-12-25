package one.matrixai.mobile;

import java.security.MessageDigest;
import java.util.Base64;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** One signed request per server challenge, independent of the ordinary X.509 format. */
final class ProviderEvidence {
    interface Sign { String sign(String message)throws Exception; }

    static String binding(String source,String purpose,String pub,String nonce,String challenge){
        if(!("xsof".equals(source)||"hms".equals(source)) ||
           !("llm".equals(purpose)||"heartbeat".equals(purpose)) ||
           !pub.matches("[0-9a-f]{128}")||!nonce.matches("[0-9a-f]{64}")||
           challenge.isEmpty()||challenge.length()>1024)throw new IllegalArgumentException();
        return "android-sdk-v1\n"+source+"\n"+purpose+"\n"+pub+"\n"+nonce+"\n"+challenge;
    }

    static byte[] digest(String text)throws Exception{
        return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
    }

    static String hex(byte[] bytes){
        StringBuilder s=new StringBuilder();
        for(byte b:bytes)s.append(Character.forDigit((b>>4)&15,16)).append(Character.forDigit(b&15,16));
        return s.toString();
    }

    static JSONObject wrap(String source,String binding,String token,Sign signer)throws Exception{
        if(token==null || token.isEmpty() || token.length()>15800)throw new HardwarePlan.Missing();
        byte[] bytes=token.getBytes(StandardCharsets.UTF_8);
        if(bytes.length>15800)throw new HardwarePlan.Missing();
        String signed=signer.sign(binding+"\n"+hex(digest(token)));
        if(!signed.matches("[0-9a-f]{128}"))throw new SecurityException();
        byte[] raw=new byte[64];
        for(int i=0;i<64;i++)raw[i]=(byte)Integer.parseInt(signed.substring(i*2,i*2+2),16);
        return new JSONObject().put("chain",new JSONArray().put("android-sdk-v1").put(source)
            .put(Base64.getEncoder().encodeToString(bytes)))
            .put("signature","s1."+Base64.getEncoder().encodeToString(raw));
    }
}
