package one.matrixai.mobile;

import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.*;

/** A visible, one-shot check. No daemon, boot trigger or connection to the reward loop. */
final class CheckSession {
    private static final AtomicBoolean BUSY=new AtomicBoolean();
    private final Main host;
    private final Client client;
    private final Vault vault;
    private volatile Thread active;
    private static final String OUTBOX="checkReport";
    CheckSession(Main host,Client client){
        this.host=host;this.client=client;vault=new Vault(host);
    }
    void stop(){Thread t=active;if(t!=null)t.interrupt();}
    static long now(){return System.currentTimeMillis()/1000;}
    private static void requireHost(String node){
        WorkProtocol.require(node.equals(HeartbeatNodes.FIRST)||node.equals(HeartbeatNodes.SECOND));
    }
    private JSONObject exchange(String node,Identity identity,WorkProtocol protocol,JSONObject report)throws Exception{
        requireHost(node);
        JSONObject caps=report==null?protocol.capabilities(MediaInbox.target(host)):null;
        JSONObject body=new JSONObject().put("device_pubkey",identity.pub).put("client_user_key","clawd-nni-work")
            .put("worker_capabilities",caps).put("work_report",report);
        JSONObject challenge=client.nniAt(node,"work/request",body);
        String verified=WorkProtocol.challenge(challenge,caps,report,now());
        String request=challenge.getString("task_id");
        if(!host.foreground()||Thread.currentThread().isInterrupted())throw new InterruptedIOException();
        JSONObject response=client.nniAt(node,"work/verify",new JSONObject()
            .put("task_id",request).put("signature",identity.sign(verified)));
        return protocol.read(response,request,report!=null,now());
    }
    private void storeHistory(JSONObject entry)throws Exception{
        JSONArray prior=history(),updated=new JSONArray();
        JSONObject copy=new JSONObject(entry.toString());
        copy.remove("preview");
        updated.put(copy);
        for(int i=0;i<Math.min(prior.length(),29);i++)updated.put(prior.get(i));
        if(!host.getSharedPreferences("checks",0).edit().putString("rows",updated.toString()).commit())throw new IOException();
    }
    JSONArray history()throws Exception{
        return new JSONArray(host.getSharedPreferences("checks",0).getString("rows","[]"));
    }
    private JSONObject answer(String status)throws Exception{return new JSONObject().put("status",status);}
    private void saveReport(String node,JSONObject report)throws Exception{
        vault.write(OUTBOX,new JSONObject().put("node",node).put("report",report).toString());
    }
    private JSONObject perform(String name)throws Exception{
        if(!host.foreground())return answer("stopped");
        boolean remote="claim".equals(name);
        JSONObject job=null;
        Identity identity=null;
        WorkProtocol protocol=null;
        String node=null;
        if(remote){
            String pub=Identity.existingPublicKey();
            if(pub.isEmpty() || vault.read("bound").isEmpty() || !vault.read("owner").equals(vault.read("bound")))return answer("unbound");
            String arch=Build.SUPPORTED_ABIS[0];
            if(!arch.equals("arm64-v8a")&&!arch.equals("x86_64"))return answer("unsupported");
            identity=new Identity(host);
            WorkProtocol.require(pub.equals(identity.pub));
            try(BufferedReader in=new BufferedReader(new InputStreamReader(host.getAssets().open("work_assignment.pub"),StandardCharsets.US_ASCII))){
                protocol=new WorkProtocol(in.readLine(),pub,arch.equals("arm64-v8a")?"aarch64":"x86_64");
            }
            String prior=vault.read(OUTBOX);
            if(!prior.isEmpty()){
                JSONObject saved=new JSONObject(prior);
                try{exchange(saved.getString("node"),identity,protocol,saved.getJSONObject("report"));}
                catch(WorkProtocol.ReportExpired expired){
                    vault.write(OUTBOX,"");
                    return answer("expired");
                }
                vault.write(OUTBOX,"");
                return answer("reported");
            }
            node=client.nodes.selected();
            if(!node.equals(HeartbeatNodes.FIRST)&&!node.equals(HeartbeatNodes.SECOND))return answer("node");
            job=exchange(node,identity,protocol,null);
            if(job==null)return answer("idle");
            name=job.getString("check");
            // Persist a terminal fallback before starting. An interruption never repeats a check.
            saveReport(node,WorkProtocol.report(job,"interrupted",0,new JSONObject()));
        }
        WorkProtocol.require(WorkProtocol.CHECKS.contains(name));
        final String check=name;
        host.runOnUiThread(()->host.checkProgress(check));
        long start=SystemClock.elapsedRealtime();
        JSONObject metrics=new JSONObject(),view=new JSONObject();
        String failure=null;
        try{
            new DeviceChecks(host,client).run(name,metrics,view);
        }catch(Exception | LinkageError ex){
            failure=Thread.currentThread().isInterrupted() || ex instanceof InterruptedException || !host.foreground()?"stopped":"check_failed";
        }
        long elapsed=SystemClock.elapsedRealtime()-start;
        view.put("name",name).put("at",now()).put("remote",remote).put("metrics",metrics)
            .put("elapsed",elapsed).put("status",failure==null?"ok":failure);
        if(remote){
            JSONObject result=WorkProtocol.report(job,failure,elapsed,metrics);
            saveReport(node,result);
            try{
                exchange(node,identity,protocol,result);
                vault.write(OUTBOX,"");
            }catch(WorkProtocol.ReportExpired expired){
                vault.write(OUTBOX,"");
                view.put("expired",true);
            }catch(Exception ex){view.put("pending",true);}
        }
        storeHistory(view);
        return view;
    }
    JSONObject run(String name)throws Exception{
        if(!BUSY.compareAndSet(false,true))return answer("busy");
        active=Thread.currentThread();
        try{return perform(name);}
        catch(SecurityException e){return answer("rejected");}
        catch(Exception e){return answer(active.isInterrupted()||!host.foreground()?"stopped":"unreachable");}
        finally{Thread.interrupted();active=null;BUSY.set(false);}
    }
}
