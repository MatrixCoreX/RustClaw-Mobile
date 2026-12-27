package one.matrixai.mobile;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.bouncycastle.crypto.ec.CustomNamedCurves;
import org.bouncycastle.crypto.params.*;
import org.bouncycastle.crypto.signers.ECDSASigner;
import org.bouncycastle.util.encoders.Hex;
import org.json.*;

/** NNI work poll v1 / signed control and assignments v2, shared with desktop. */
final class WorkProtocol {
    // Only a verified terminal reply may retire a report that was never accepted.
    static final class ReportExpired extends Exception {}
    static final List<String> CHECKS=Collections.unmodifiableList(Arrays.asList("browse","interact","network","availability","cdn","layout","playback","media","ai"));
    final String device, arch;
    private final boolean mediaOnly;
    private final String keyId;
    private final ECPublicKeyParameters verifier;
    WorkProtocol(String key,String device,String arch)throws Exception{
        this(key,device,arch,false);
    }
    WorkProtocol(String key,String device,String arch,boolean mediaOnly)throws Exception{
        this.mediaOnly=mediaOnly;
        require(key.matches("0[23][0-9a-f]{64}") && device.matches("[a-f0-9]{128}") &&
                ("aarch64".equals(arch) || "x86_64".equals(arch)));
        byte[] bytes=Hex.decode(key);
        keyId=Hex.toHexString(MessageDigest.getInstance("SHA-256").digest(bytes));
        ECDomainParameters curve=new ECDomainParameters(CustomNamedCurves.getByName("secp256k1"));
        verifier=new ECPublicKeyParameters(curve.getCurve().decodePoint(bytes),curve);
        this.device=device;this.arch=arch;
    }
    static void require(boolean ok){
        if(!ok)throw new SecurityException("work_verification_failed");
    }
    static String hash(String s)throws Exception{
        return Hex.toHexString(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
    }
    JSONObject capabilities(String installation)throws Exception{
        JSONArray refs=new JSONArray();
        if(mediaOnly)refs.put(PublicPost.CAPABILITY);
        else for(String name:CHECKS)refs.put("android.check."+name);
        return new JSONObject().put("protocol_version",1).put("platform","android").put("arch",arch)
            .put("supported_task_types",new JSONArray().put("capability_v1"))
            .put("worker_instance_id",installation).put("capability_refs",refs);
    }
    JSONObject capabilities(JSONObject active, String installation)throws Exception{
        JSONObject caps=capabilities(installation);
        if(active!=null)caps.put("active_lease",new JSONObject()
            .put("task_id",active.getString("task_id")).put("attempt",active.getInt("attempt"))
            .put("lease_token_sha256",hash(active.getString("lease_token"))));
        return caps;
    }
    static String challenge(JSONObject issued,JSONObject caps,JSONObject report,long now)throws Exception{
        String id=issued.getString("task_id"),nonce=issued.getString("work_challenge_nonce");
        long expires=issued.getLong("expires_at_ts");
        require(id.matches("nni-work-poll-[a-f0-9]{32}") && nonce.matches("[0-9a-f]{64}") &&
            now<expires && expires<=now+240);
        String digest=hash(String.join("\0","nni-work-poll-v1",id,nonce,hash(String.valueOf(caps)),hash(String.valueOf(report))));
        require(digest.equals(issued.getString("challenge")));
        return digest;
    }
    private JSONObject envelope(JSONObject outer,String kind,String request,long now)throws Exception{
        require(outer.length()==5 && outer.getInt("schema_version")==2 &&
            "secp256k1-sha256".equals(outer.getString("algorithm")) && keyId.equals(outer.getString("signing_key_id")));
        String raw=outer.getString("payload_canonical"),sig=outer.getString("signature");
        require(raw.length()<=16384 && sig.matches("[0-9a-f]{128}"));
        ECDSASigner signer=new ECDSASigner();
        signer.init(false,verifier);
        BigInteger r=new BigInteger(sig.substring(0,64),16),s=new BigInteger(sig.substring(64),16);
        require(s.compareTo(verifier.getParameters().getN().shiftRight(1))<=0 &&
            signer.verifySignature(Hex.decode(hash("nni-distributed-work-"+kind+"-v2\n"+raw)),r,s));
        JSONObject body=new JSONObject(raw);
        long issued=body.getLong("issued_at_unix");
        require(body.getInt("schema_version")==2 && request.equals(body.getString("heartbeat_task_id")) &&
            issued>=now-180 && issued<=now+60);
        return body;
    }
    JSONObject read(JSONObject reply,String request,boolean reporting,long now)throws Exception{
        require(request.equals(reply.getString("task_id")));
        JSONObject c=envelope(reply.getJSONObject("work_control"),"control",request,now);
        require(device.equals(c.getString("device_pubkey")) && c.isNull("work_poll_error_code"));
        String status=c.getString("work_poll_status");
        if(reporting){
            String accepted=c.getString("work_report_status");
            require("disabled".equals(status) && c.isNull("work_assignment"));
            if("error".equals(accepted) && Arrays.asList("nni_work_lease_expired","nni_work_lease_not_active",
                    "nni_work_task_not_found").contains(c.optString("work_report_error_code")))throw new ReportExpired();
            require(c.isNull("work_report_error_code") && ("accepted".equals(accepted)||"already_reported".equals(accepted)));
            return null;
        }
        require(c.isNull("work_report_error_code") && "none".equals(c.getString("work_report_status")));
        if("idle".equals(status) && c.isNull("work_assignment"))return null;
        require("leased".equals(status));
        JSONObject job=envelope(c.getJSONObject("work_assignment"),"assignment",request,now);
        require(device.equals(job.getString("target_device_pubkey")) && "android".equals(job.getString("target_platform")) &&
            arch.equals(job.getString("target_arch")) && "capability_v1".equals(job.getString("task_type")) &&
            job.getString("task_id").matches("nni-work-[a-f0-9]{32}") && job.getString("lease_token").matches("[a-f0-9]{64}") &&
            job.getInt("attempt")>=1 && job.getInt("attempt")<=5 && job.getLong("lease_expires_at_unix")>now+60);
        String raw=job.getString("payload_canonical");
        require(hash(raw).equals(job.getString("payload_sha256")));
        if(mediaOnly)return job.put("post",PublicPost.read(raw));
        for(String check:CHECKS)if(raw.equals("{\"capability\":\"android.check."+check+"\",\"args\":{}}"))
            return job.put("check",check);
        throw new SecurityException();
    }
    static JSONObject report(JSONObject job,String failure,long elapsed,JSONObject metrics)throws Exception{
        for(Iterator<String> it=metrics.keys();it.hasNext();){
            String key=it.next();
            this(key,device,arch,false);
    }
    WorkProtocol(String key,String device,String arch,boolean mediaOnly)throws Exception{
        this.mediaOnly=mediaOnly;
        require(key.matches("[a-z_]{1,35}") && metrics.get(key) instanceof Number);
        }
        JSONObject result=new JSONObject().put("status",failure==null?"success":"failed")
            .put("exit_code",failure==null?0:1).put("duration_ms",elapsed)
            .put("stdout",metrics.toString()).put("stderr","").put("stdout_truncated",false)
            .put("stderr_truncated",false).put("error_code",failure==null?JSONObject.NULL:failure);
        return new JSONObject().put("task_id",job.getString("task_id")).put("attempt",job.getInt("attempt"))
            .put("lease_token",job.getString("lease_token")).put("result",result);
    }
}
