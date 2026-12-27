package one.matrixai.mobile;

import android.os.Build;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;

/** Both phone consumers use the desktop work channel. One request at a time per device. */
final class WorkClient {
    private static final ReentrantLock CHANNEL=new ReentrantLock(true);
    static final class Unavailable extends Exception {
        final String status;
        Unavailable(String status){this.status=status;}
    }
    final String node;
    private final Main host;
    private final Client client;
    private final Identity identity;
    private final WorkProtocol protocol;
    private final String instance;
    private final BooleanSupplier permitted;

    static boolean official(String node){
        return HeartbeatNodes.FIRST.equals(node)||HeartbeatNodes.SECOND.equals(node);
    }
    WorkClient(Main host,Client client,Vault vault,boolean media,BooleanSupplier permitted)throws Exception{
        this.host=host;this.client=client;this.permitted=permitted;
        node=client.nodes.selected();
        String pub=Identity.existingPublicKey();
        if(pub.isEmpty() || vault.boundOwner().isEmpty())throw new Unavailable("unbound");
        String arch=Build.SUPPORTED_ABIS[0];
        if(!arch.equals("arm64-v8a")&&!arch.equals("x86_64"))throw new Unavailable("unsupported");
        if(host.getPackageName().endsWith(".lab"))throw new Unavailable("node");
        identity=new Identity(host);
        WorkProtocol.require(pub.equals(identity.pub));
        instance=WorkProtocol.hash("android-worker-v1:"+pub).substring(0,32);
        try(BufferedReader in=new BufferedReader(new InputStreamReader(host.getAssets().open("work_assignment.pub"),StandardCharsets.US_ASCII))){
            protocol=new WorkProtocol(in.readLine(),pub,arch.equals("arm64-v8a")?"aarch64":"x86_64",media);
        }
    }
    private void check()throws InterruptedIOException{
        if(!host.foreground()||Thread.currentThread().isInterrupted()||!permitted.getAsBoolean())throw new InterruptedIOException();
    }
    private static long now(){return System.currentTimeMillis()/1000;}
    JSONObject claim()throws Exception{
        if(!official(node))throw new Unavailable("node");
        return exchange(node,null,null);
    }
    void renew(JSONObject job)throws Exception{
        WorkProtocol.require(exchange(node,null,job)==null);
    }
    void report(String coordinator,JSONObject result)throws Exception{
        exchange(coordinator,result,null);
    }
    private JSONObject exchange(String coordinator,JSONObject report,JSONObject active)throws Exception{
        WorkProtocol.require(official(coordinator));
        CHANNEL.lockInterruptibly();
        try{
            check();
            JSONObject caps=report==null?protocol.capabilities(active,instance):null;
            JSONObject body=new JSONObject().put("device_pubkey",identity.pub).put("client_user_key","clawd-nni-work")
                .put("worker_capabilities",caps).put("work_report",report);
            JSONObject challenge=client.nniAt(coordinator,"work/request",body);
            String verified=WorkProtocol.challenge(challenge,caps,report,now());
            String request=challenge.getString("task_id");
            check();
            String signature=identity.sign(verified);
            check();
            JSONObject response=client.nniAt(coordinator,"work/verify",new JSONObject()
                .put("task_id",request).put("signature",signature));
            return protocol.read(response,request,report!=null,now());
        }finally{CHANNEL.unlock();}
    }
}
