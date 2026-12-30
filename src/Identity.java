package one.matrixai.mobile;

import android.content.Context;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.bouncycastle.asn1.*;
import org.bouncycastle.crypto.digests.SHA256Digest;
import org.bouncycastle.crypto.ec.CustomNamedCurves;
import org.bouncycastle.crypto.params.*;
import org.bouncycastle.crypto.signers.*;
import org.bouncycastle.util.encoders.Hex;
import org.json.JSONObject;

final class Identity {
    private static final String CHIP = "mobile.simulated.p256.v1";
    private static final ECDomainParameters K1 = new ECDomainParameters(CustomNamedCurves.getByName("secp256k1"));
    private final PrivateKey key;
    final String pub, fingerprint;
    private static String hex(BigInteger n) { return String.format(Locale.ROOT,"%064x",n); }

    private static String point(java.security.cert.Certificate cert) {
        java.security.spec.ECPoint p=((ECPublicKey)cert.getPublicKey()).getW();
        return hex(p.getAffineX())+hex(p.getAffineY());
    }
    // A read must never enroll a new device or replace a missing key.
    static synchronized String existingPublicKey() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        java.security.cert.Certificate cert=ks.getCertificate(CHIP);
        return cert==null ? "" : point(cert);
    }

    Identity(Context app) throws Exception {
        String id = Settings.Secure.getString(app.getContentResolver(),Settings.Secure.ANDROID_ID);
        if (id==null || !id.matches("[0-9a-fA-F]{1,16}") || id.matches("0+")) throw new Client.Warning("无法获取本机标识");
        Mac mac=Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(id.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
        fingerprint=Hex.toHexString(mac.doFinal("nni-simulated-reward-device-v1".getBytes(StandardCharsets.UTF_8)));
        KeyStore ks=signingStore();
        key=(PrivateKey)ks.getKey(CHIP,null);
        pub=point(ks.getCertificate(CHIP));
    }
    private static synchronized KeyStore signingStore() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(!ks.containsAlias(CHIP)) {
            KeyPairGenerator g=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,"AndroidKeyStore");
            g.initialize(new KeyGenParameterSpec.Builder(CHIP,KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256).build());
            g.generateKeyPair();
        }
        return ks;
    }
    JSONObject claim() throws Exception {
        return new JSONObject().put("device_pubkey",pub).put("simulated_fingerprint",fingerprint);
    }
    void checkBind(JSONObject t,String owner) throws Exception {
        String task=t.getString("task_id"), challenge=t.getString("challenge");
        if(!pub.equals(t.getString("device_pubkey")) || !owner.equals(t.getString("asset_owner_pubkey")) ||
            t.optBoolean("previous_owner_signature_required")) throw new Client.Warning("账户与设备不匹配");
        if(!t.getBoolean("owner_signature_required") && task.matches("nni-join-[0-9a-f]{32}") &&
                challenge.matches("[0-9a-f]{64}")) return;
        JSONObject p=new JSONObject(challenge);
        if(!task.matches("nni-join-sim-[0-9a-f]{32}") || !t.getBoolean("owner_signature_required") ||
            p.getInt("schema_version")!=1 || !"bind_asset_owner".equals(p.getString("action")) ||
            !"nni-server-v1".equals(p.getString("server_identity")) || !task.equals(p.getString("task_id")) ||
            !pub.equals(p.getString("device_pubkey")) || !owner.equals(p.getString("asset_owner_pubkey")) ||
            !fingerprint.equals(p.getString("simulated_fingerprint")) || !p.getString("nonce").matches("[0-9a-f]{32}") ||
            p.getLong("expires_at_unix")<=System.currentTimeMillis()/1000) throw new Client.Warning("绑定校验失败");
    }
    @SuppressWarnings("deprecation")
    boolean secureDeviceKey() throws GeneralSecurityException {
        android.security.keystore.KeyInfo info=KeyFactory.getInstance(key.getAlgorithm(),"AndroidKeyStore")
            .getKeySpec(key,android.security.keystore.KeyInfo.class);
        return info.isInsideSecureHardware() && info.getOrigin()==KeyProperties.ORIGIN_GENERATED;
    }
    String sign(String text) throws Exception {
        Signature s=Signature.getInstance("SHA256withECDSA");
        s.initSign(key);
        s.update(text.getBytes(StandardCharsets.UTF_8));
        ASN1Sequence pair=ASN1Sequence.getInstance(s.sign());
        return hex(ASN1Integer.getInstance(pair.getObjectAt(0)).getPositiveValue())+
               hex(ASN1Integer.getInstance(pair.getObjectAt(1)).getPositiveValue());
    }
    private static String signK1(ECPrivateKeyParameters privateKey,String text) throws Exception {
        ECDSASigner s=new ECDSASigner(new HMacDSAKCalculator(new SHA256Digest()));
        s.init(true,privateKey);
        BigInteger[] pair=s.generateSignature(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        return hex(pair[0])+hex(pair[1].min(K1.getN().subtract(pair[1])));
    }
    static String ownerSign(String secret,String text) throws Exception {
        return signK1(new ECPrivateKeyParameters(new BigInteger(secret,16),K1),text);
    }
    static final class Session {
        private final ECPrivateKeyParameters key;
        final String pub;
        Session() {
            org.bouncycastle.crypto.generators.ECKeyPairGenerator g=new org.bouncycastle.crypto.generators.ECKeyPairGenerator();
            g.init(new ECKeyGenerationParameters(K1,new SecureRandom()));
            org.bouncycastle.crypto.AsymmetricCipherKeyPair p=g.generateKeyPair();
            key=(ECPrivateKeyParameters)p.getPrivate();
            pub=Hex.toHexString(((ECPublicKeyParameters)p.getPublic()).getQ().getEncoded(true));
        }
        String sign(String text) throws Exception { return signK1(key,text); }
    }
}
