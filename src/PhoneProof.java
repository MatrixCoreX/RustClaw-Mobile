package one.matrixai.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.Certificate;
import java.security.spec.ECGenParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/** An attested signing key is independent of the asset and device identity keys. */
final class PhoneProof {
    static final String DENIED = "无法验证手机或应用。请在未解锁系统的真机上安装最新正式版。";
    static final String NETWORK = "手机需要联网更新硬件证明密钥。请检查网络和系统更新后重试。";
    static final String UNSUPPORTED = "此系统暂时无法提供可信硬件证明。请更新手机系统后重试。";
    static final String RETRY = "真机验证服务暂不可用，请稍后重试。";

    static void attach(Context app, String purpose, String pub, JSONObject task, JSONObject reply)
            throws Exception {
        attach(app,purpose,pub,task,reply,null);
    }

    static void attachReward(Context app,Identity chip,JSONObject task,JSONObject reply) throws Exception {
        RewardPhone.screen();
        attach(app,"heartbeat",chip.pub,task,reply,chip);
    }

    private static void attach(Context app,String purpose,String pub,JSONObject task,JSONObject reply,
                               Identity rewardChip) throws Exception {
        if (!task.has("android_nonce")) return; // The server owns the admission policy.
        String nonce=task.optString("android_nonce","");
        if(!nonce.matches("[0-9a-f]{64}") || !pub.matches("[0-9a-f]{128}") ||
            !(purpose.equals("heartbeat") || purpose.equals("llm"))) throw new Client.Warning(DENIED);
        try {
            reply.put("android_proof",sign(app,purpose,pub,nonce,task.getString("challenge")));
        } catch (HardwarePlan.Missing unavailable) {
            try {
                reply.put("android_proof",new DeviceProviders(app).attest(app,purpose,pub,nonce,task.getString("challenge")));
            } catch (HardwarePlan.Missing e) {
                if(network(unavailable))throw new Client.Warning(NETWORK);
                if(rewardChip==null || !"heartbeat".equals(purpose) ||
                   !Boolean.TRUE.equals(task.opt("android_compatibility_allowed")))
                    throw new Client.Warning(UNSUPPORTED);
                try {
                    reply.put("android_compatibility",RewardPhone.assess(app,rewardChip,task));
                } catch(Client.Warning denied){throw denied;}
                catch(Exception failed){throw new Client.Warning(RewardAssessment.INCOMPLETE);}
            } catch (Exception invalid) { throw new Client.Warning(DENIED); }
        } catch (Exception unavailable) {
            if(android.os.Build.VERSION.SDK_INT>=33) {
                for(Throwable cause=unavailable; cause!=null; cause=cause.getCause()) {
                    String retry=Provisioning.message(cause);
                    if(retry!=null) throw new Client.Warning(retry);
                }
            }
            throw new Client.Warning(DENIED);
        }
    }

    private static boolean network(Throwable failure) {
        if(android.os.Build.VERSION.SDK_INT<33)return false;
        for(Throwable t=failure;t!=null;t=t.getCause())
            if(t instanceof android.security.KeyStoreException)return Provisioning.offline(t);
        return false;
    }

    private static void generate(KeyStore store,String alias,byte[] expected,boolean box) throws Exception {
        try {
            KeyPairGenerator generator=KeyPairGenerator.getInstance("EC","AndroidKeyStore");
            KeyGenParameterSpec.Builder spec=new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256).setAttestationChallenge(expected);
            if(box)spec.setIsStrongBoxBacked(true);
            generator.initialize(spec.build());
            generator.generateKeyPair();
        } catch (android.security.keystore.StrongBoxUnavailableException | InvalidAlgorithmParameterException |
                 UnsupportedOperationException unavailable) {
            throw new HardwarePlan.Missing(unavailable);
        } catch (ProviderException e) {
            if(network(e))throw new HardwarePlan.Missing(e);
            throw e;
        }
        Certificate[] chain=store.getCertificateChain(alias);
        if(chain==null || chain.length<3 || !(chain[0] instanceof java.security.cert.X509Certificate) ||
           ((java.security.cert.X509Certificate)chain[0]).getExtensionValue("1.3.6.1.4.1.11129.2.1.17")==null)
            throw new HardwarePlan.Missing();
    }

    private static final class Provisioning {
        static boolean offline(Throwable cause) {
            if(!(cause instanceof android.security.KeyStoreException)) return false;
            android.security.KeyStoreException e=(android.security.KeyStoreException)cause;
            return e.isTransientFailure() &&
                (e.getRetryPolicy()==android.security.KeyStoreException.RETRY_WHEN_CONNECTIVITY_AVAILABLE ||
                (e.getNumericErrorCode()==android.security.KeyStoreException.ERROR_ATTESTATION_KEYS_UNAVAILABLE &&
                 e.getRetryPolicy()==android.security.KeyStoreException.RETRY_WITH_EXPONENTIAL_BACKOFF));
        }
        static String message(Throwable cause) {
            if(!(cause instanceof android.security.KeyStoreException)) return null;
            android.security.KeyStoreException failure=(android.security.KeyStoreException)cause;
            if(offline(cause))return NETWORK;
            return failure.isTransientFailure()?RETRY:DENIED;
        }
    }

    private static String encode(byte[] input) { return Base64.encodeToString(input,Base64.NO_WRAP); }

    private static synchronized JSONObject sign(Context app, String purpose, String pub,
            String nonce, String challenge) throws Exception {
        String binding=purpose+"\n"+pub+"\n"+nonce;
        byte[] expected=MessageDigest.getInstance("SHA-256").digest(
            ("android-key-v1\n"+binding).getBytes(StandardCharsets.UTF_8));
        String alias="attested.proof.v1."+purpose;
        SharedPreferences prefs=app.getSharedPreferences("proof",Context.MODE_PRIVATE);
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        // Rotate when the issuer's challenge or installed release changes. A heartbeat
        // still signs its own fresh task, without exhausting remote provisioning keys.
        String generation=encode(expected)+"."+app.getPackageManager()
            .getPackageInfo(app.getPackageName(),0).getLongVersionCode();
        String current=prefs.getString(alias+".active",alias);
        return ProofRotation.run(alias,current,prefs.getString(alias,""),generation,store.containsAlias(current),
            new ProofRotation.Keys<JSONObject>(){
                public void generate(String next) throws Exception {
                    HardwarePlan.generate(DeviceProviders.hasBox(app),box->PhoneProof.generate(store,next,expected,box));
                }
                public boolean provisioningOffline(Exception failure) {
                    return network(failure);
                }
                public JSONObject sign(String key,boolean continuity) throws Exception {
                    return request(store,key,binding,challenge,continuity);
                }
                public void commit(String next) throws Exception {
                    if(!prefs.edit().putString(alias+".active",next).putString(alias,generation).commit())
                        throw new GeneralSecurityException();
                    if(store.containsAlias(current))store.deleteEntry(current);
                }
            });
    }

    private static JSONObject request(KeyStore store,String alias,String binding,String challenge,
                                      boolean continuity) throws Exception {
        Certificate[] chain=store.getCertificateChain(alias);
        if(chain==null || chain.length<3 || chain.length>7) throw new GeneralSecurityException();
        JSONArray certs=new JSONArray();
        for(Certificate cert:chain) certs.put(encode(cert.getEncoded()));
        Signature signature=Signature.getInstance("SHA256withECDSA");
        signature.initSign((PrivateKey)store.getKey(alias,null));
        signature.update(ProofRotation.message(continuity,binding,challenge).getBytes(StandardCharsets.UTF_8));
        return new JSONObject().put("chain",certs).put("signature",(continuity?ProofRotation.CONTINUITY:"")+encode(signature.sign()));
    }
}
