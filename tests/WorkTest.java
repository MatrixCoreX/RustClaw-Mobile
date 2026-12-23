package one.matrixai.mobile;

import java.io.*;
import org.json.JSONObject;

public class WorkTest {
    interface Throwing {void run()throws Exception;}
    static void rejected(Throwing test)throws Exception{
        try{test.run();throw new AssertionError("unexpected grant");}
        catch(SecurityException expected){}
    }
    public static void main(String[] args)throws Exception{
        if(args.length==0){
            String device="a".repeat(128),arch="aarch64";
            var key=java.nio.file.Files.readString(java.nio.file.Path.of("configs/work_assignment.pub")).trim();
            WorkProtocol p=new WorkProtocol(key,device,arch);
            var caps=p.capabilities("b".repeat(32));
            if(caps.getJSONArray("capability_refs").length()!=9)throw new AssertionError();
            var req=new JSONObject().put("task_id","nni-work-poll-"+"a".repeat(32)).put("work_challenge_nonce","b".repeat(64))
                .put("expires_at_ts",100).put("challenge","0".repeat(64));
            rejected(()->WorkProtocol.challenge(req,caps,null,80));
            rejected(()->WorkProtocol.challenge(req,caps,null,120));
            rejected(()->WorkProtocol.report(new JSONObject(),null,1,new JSONObject().put("private","not a metric")));
            System.out.println("Work key, capability allowlist and challenge guard passed");
            return;
        }
        BufferedReader reader=new BufferedReader(new InputStreamReader(System.in));
        String line;
        while((line=reader.readLine())!=null){
            JSONObject msg=new JSONObject(line);
            WorkProtocol p=new WorkProtocol(msg.getString("pub"),"a".repeat(128),"aarch64");
            var caps=p.capabilities("b".repeat(32));
            if(!msg.has("request")){System.out.println(caps);continue;}
            JSONObject request=msg.getJSONObject("request");
            String id=request.getString("task_id");
            var report=msg.optJSONObject("report");
            WorkProtocol.challenge(request,report==null?caps:null,report,2000);
            var reply=msg.getJSONObject("reply");
            rejected(()->p.read(reply,id+"x",report!=null,2000));
            rejected(()->p.read(reply,id,report!=null,2400));
            var bad=new JSONObject(reply.toString());
            bad.getJSONObject("work_control").put("signature","f".repeat(128));
            rejected(()->p.read(bad,id,report!=null,2000));
            if(msg.optBoolean("deny")){
                rejected(()->p.read(reply,id,false,2000));System.out.println("{}");continue;
            }
            if(msg.optBoolean("expired")){
                try{p.read(reply,id,true,2000);throw new AssertionError("stale receipt");}
                catch(WorkProtocol.ReportExpired expected){System.out.println("{}");continue;}
            }
            var job=p.read(reply,id,report!=null,2000);
            if(job==null){System.out.println("{}");continue;}
            System.out.println(WorkProtocol.report(job,null,103,new JSONObject().put("checks",1)));
        }
    }
}
