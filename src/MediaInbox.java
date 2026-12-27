package one.matrixai.mobile;

import android.app.KeyguardManager;
import android.os.SystemClock;
import java.net.URI;
import java.util.concurrent.*;
import java.util.concurrent.locks.ReentrantLock;
import org.json.JSONObject;

/** Foreground-only consumer of signed public post assignments. No exported receiver. */
final class MediaInbox {
    // The former permission to import individual invitations never grants queue access.
    private static final String GRANT="edgeMediaAccess", OUTBOX="edgeMediaReport";
    private static final ReentrantLock SESSION=new ReentrantLock(true);
    private final Main host;
    private final Client client;
    private final Vault vault;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService renewals=Executors.newSingleThreadScheduledExecutor();
    private volatile int generation;
    private volatile MediaTransfer current;
    private Future<?> loop;
    private boolean ready;

    MediaInbox(Main host,Client client){
        this.host=host;this.client=client;vault=new Vault(host);
    }
    private static String scope(Vault vault)throws Exception{
        String owner=vault.boundOwner(),device=Identity.existingPublicKey();
        if(owner.isEmpty() || device.isEmpty())throw new WorkClient.Unavailable("unbound");
        return WorkProtocol.hash(PublicPost.CAPABILITY+"\0"+device+"\0"+owner);
    }
    static boolean enabled(Vault vault){
        try{
            String stored=vault.read(GRANT);
            return !stored.isEmpty() && stored.equals(scope(vault));
        }catch(Exception unavailable){return false;}
    }
    // Only the local settings operation changes authorization. Rebinding requires fresh consent.
    synchronized String configure(boolean allow)throws Exception{
        if(allow){
            if(!host.foreground() || locked())return "paused";
            try{
                WorkClient work=new WorkClient(host,client,vault,true,()->false);
                if(!WorkClient.official(work.node))return "node";
                vault.write(GRANT,scope(vault));
            }catch(WorkClient.Unavailable unavailable){return unavailable.status;}
        }else vault.write(GRANT,"");
        host.runOnUiThread(()->{stop();if(allow)startPending();});
        return allow?"on":"off";
    }
    private boolean locked(){return host.getSystemService(KeyguardManager.class).isKeyguardLocked();}
    void ready(){ready=true;startPending();}
    void startPending(){
        if(!ready || !host.foreground() || locked() || worker.isShutdown() || (loop!=null && !loop.isDone()))return;
        final int session=++generation;
        loop=worker.submit(()->consume(session));
    }
    void cancelCurrent(){MediaTransfer task=current;if(task!=null)task.cancel();}
    void stop(){
        generation++;
        cancelCurrent();
        if(loop!=null)loop.cancel(true);
        loop=null;
        host.mediaProgress("",0,0);
        host.mediaQueueState("paused");
    }
    void close(){stop();worker.shutdownNow();renewals.shutdownNow();}
    private boolean active(int session){
        return session==generation && !Thread.currentThread().isInterrupted() && host.foreground() && !locked();
    }
    private void state(int session,String label){
        host.runOnUiThread(()->{if(session==generation)host.mediaQueueState(label);});
    }
    private void progress(int session,String site,int index,int total){
        host.runOnUiThread(()->{if(session==generation)host.mediaProgress(site,index,total);});
    }
    private void consume(int session){
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
        int failures=0;
        try{
            SESSION.lockInterruptibly();
            try{
                while(active(session)){
                    if(!enabled(vault)){state(session,"off");return;}
                    try{
                        WorkClient work=new WorkClient(host,client,vault,true,()->active(session) && enabled(vault));
                        if(!WorkClient.official(work.node))throw new WorkClient.Unavailable("node");
                        String saved=vault.read(OUTBOX);
                        if(!saved.isEmpty()){
                            state(session,"reporting");
                            JSONObject pending=new JSONObject(saved);
                            try{work.report(pending.getString("node"),pending.getJSONObject("report"));}
                            catch(WorkProtocol.ReportExpired expired){ /* Signed terminal lease status. */ }
                            vault.write(OUTBOX,"");
                        }else{
                            state(session,"waiting");
                            JSONObject job=work.claim();
                            if(job!=null){
                                // A lost response or process death must never cause a second download.
                                save(work.node,WorkProtocol.report(job,"interrupted",0,new JSONObject()));
                                if(active(session) && enabled(vault))execute(session,work,job);
                            }else Thread.sleep(500);
                        }
                        failures=0;
                    }catch(InterruptedException interrupted){throw interrupted;}
                    catch(WorkClient.Unavailable e){state(session,e.status);Thread.sleep(5000);}
                    catch(Exception e){
                        if(!active(session))return;
                        state(session,e instanceof SecurityException?"rejected":"retry");
                        Thread.sleep(1000L<<Math.min(5,failures++));
                    }
                }
            }finally{SESSION.unlock();}
        }catch(InterruptedException stopped){Thread.currentThread().interrupt();}
    }
    private void save(String node,JSONObject report)throws Exception{
        vault.write(OUTBOX,new JSONObject().put("node",node).put("report",report).toString());
    }
    private void execute(int session,WorkClient work,JSONObject job)throws Exception{
        URI post=PublicPost.url(job.getString("post"));
        String site=MediaTask.Source.from(post).pages[0];
        MediaTransfer task=new MediaTransfer(host.getApplicationContext(),post,
            (i,n)->progress(session,site,i,n));
        WorkProtocol.require(MediaTransfer.ADMIN_BUSY.compareAndSet(false,true));
        ScheduledFuture<?> renewal=null;
        try{
            current=task;
            if(!active(session) || !enabled(vault))return;
            long start=SystemClock.elapsedRealtime();
            progress(session,site,0,0);
            renewal=renewals.scheduleWithFixedDelay(()->{
                if(current!=task || task.cancelled())return;
                try{
                    if(active(session) && enabled(vault))work.renew(job);
                    else task.cancel();
                }catch(Exception unavailable){task.cancel();}
            },20,20,TimeUnit.SECONDS);
            String failure=null;
            try{
                task.run(true);
                if(task.saved!=task.total)failure="partial";
            }catch(MediaTransfer.TooLarge limit){failure="too_large";}
            catch(Exception e){failure="save_failed";}
            if(task.cancelled())failure="stopped";
            JSONObject metrics=new JSONObject().put("saved",task.saved).put("received",task.received());
            save(work.node,WorkProtocol.report(job,failure,SystemClock.elapsedRealtime()-start,metrics));
        }finally{
            current=null;
            if(renewal!=null)renewal.cancel(true);
            MediaTransfer.ADMIN_BUSY.set(false);
            progress(session,"",0,0);
        }
    }
}
