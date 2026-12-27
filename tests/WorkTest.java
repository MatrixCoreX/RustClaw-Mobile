package one.matrixai.mobile;

import java.io.*;
import org.json.JSONObject;

public class WorkTest {
    interface Throwing {void run()throws Exception;}
    static void rejected(Throwing test)throws Exception{
        try{test.run();throw new AssertionError("unexpected grant");}
        catch(SecurityException expected){}
    }
    // Actual /work/verify responses from an in-memory Core using a disposable signing key.
    private static void mediaQueue()throws Exception{
        var fixture=new JSONObject(java.nio.file.Files.readString(java.nio.file.Path.of("tests/work-media.json")));
        String key=fixture.getString("key"),device="a".repeat(128),instance="b".repeat(32);
        var media=new WorkProtocol(key,device,"aarch64",true);
        var checks=new WorkProtocol(key,device,"aarch64");
        var other=new WorkProtocol(key,"f".repeat(128),"aarch64",true);
        var refs=media.capabilities(instance).getJSONArray("capability_refs");
        if(refs.length()!=1||!refs.getString(0).equals(PublicPost.CAPABILITY))throw new AssertionError();
        var posts=new java.util.HashSet<String>();
        for(int i=0;i<2;i++){
            var frame=fixture.getJSONArray("frames").getJSONObject(i);
            var reply=frame.getJSONObject("claim");
            String id=reply.getString("task_id");
            rejected(()->checks.read(reply,id,false,2000));
            rejected(()->other.read(reply,id,false,2000));
            rejected(()->media.read(reply,id+"x",false,2000));
            rejected(()->media.read(reply,id,false,2300));
            var tampered=new JSONObject(reply.toString());
            tampered.getJSONObject("work_control").put("signature","f".repeat(128));
            rejected(()->media.read(tampered,id,false,2000));
            var job=media.read(reply,id,false,2000);
            String post=job.getString("post");
            if(!posts.add(post))throw new AssertionError();
            var lease=media.capabilities(job,instance).getJSONObject("active_lease");
            if(lease.has("lease_token") || !lease.getString("lease_token_sha256").equals(
                WorkProtocol.hash(job.getString("lease_token"))))throw new AssertionError();
            var renew=frame.getJSONObject("renew");
            if(media.read(renew,renew.getString("task_id"),false,2000)!=null)throw new AssertionError();
            rejected(()->WorkProtocol.report(job,null,103,new JSONObject().put("other",1)));
            var result=WorkProtocol.report(job,null,103,new JSONObject().put("saved",1).put("received",12));
            if(result.toString().contains(post)||result.toString().contains("https"))throw new AssertionError();
            var ack=frame.getJSONObject("report");
            rejected(()->media.read(ack,id,true,2000));
            if(media.read(ack,ack.getString("task_id"),true,2000)!=null)throw new AssertionError();
        }
        var idle=fixture.getJSONObject("idle");
        if(media.read(idle,idle.getString("task_id"),false,2000)!=null ||
            !posts.equals(java.util.Set.of("douyin-video:123","xhs:0123456789abcdef01234567")))throw new AssertionError();
        for(String post:new String[]{"douyin-note:123","bilibili:BV0123456789","weibo:32:abcde",
                "tiktok:some.name:123","toutiao:123","kuaishou:abcd_1"}){
            MediaTask.Source.from(PublicPost.url(post));
        }
        for(String bad:new String[]{"https://www.douyin.com/video/1","douyin-video:1?a","file:///tmp/x",
                "xhs:123","tiktok:../name:12","weibo:1:12345/","douyin-note:1\",\"url\":\"x"})
            rejected(()->PublicPost.read("{\"capability\":\"android.media.save\",\"args\":{\"post\":\""+bad+"\"}}"));
        rejected(()->PublicPost.read("{\"capability\":\"android.check.media\",\"args\":{}}"));
    }
    public static void main(String[] args)throws Exception{
        if(args.length==0){
            mediaQueue();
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
