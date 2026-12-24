package mobile.location;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executor;
import org.json.JSONException;
import org.json.JSONObject;

/** A single, explicitly requested foreground lookup. Only area names cross the UI bridge. */
public final class MeetupArea {
    public static final int PERMISSION_REQUEST = 722;
    private static final String COARSE = Manifest.permission.ACCESS_COARSE_LOCATION;
    private final Activity activity;
    private final Executor worker;
    private final Handler ui = new Handler(Looper.getMainLooper());
    public interface Result { void accept(int id, JSONObject area); }
    private final Result deliver;
    private boolean resumed, asking;
    private Lookup current;

    public MeetupArea(Activity activity, Executor worker, Result deliver) {
        this.activity=activity;
        this.worker=worker;
        this.deliver=deliver;
    }
    private static JSONObject status(String value){
        try { return new JSONObject().put("status",value); }
        catch(JSONException e){ throw new IllegalStateException(e); }
    }
    private boolean granted(){
        return activity.checkSelfPermission(COARSE)==PackageManager.PERMISSION_GRANTED;
    }
    public void request(int id, boolean chinese){
        if(!resumed || current!=null || asking || !activity.hasWindowFocus()){
            deliver.accept(id,status("unavailable"));
            return;
        }
        Lookup call=new Lookup(id,chinese ? Locale.SIMPLIFIED_CHINESE : Locale.ENGLISH);
        current=call;
        try {
            if(!Geocoder.isPresent()){call.finish(status("unsupported"));return;}
            if(granted()){call.start();return;}
            asking=true;
            activity.requestPermissions(new String[]{COARSE},PERMISSION_REQUEST);
        } catch(RuntimeException e){
            asking=false;
            call.finish(status("unavailable"));
        }
    }
    public void permissionResult(){
        if(!asking)return;
        asking=false;
        if(current==null)return;
        if(!granted())current.finish(status("denied"));
        else if(resumed)current.start();
        // Android may deliver the permission result before onResume.
    }
    public void resume(){
        resumed=true;
        if(current!=null && !asking && !current.started)current.start();
    }
    public void pause(){
        resumed=false;
        if(!asking)cancel();
    }
    public void cancel(){
        if(current!=null)current.finish(status("cancelled"));
    }

    private final class Lookup {
        final int id;
        final Locale locale;
        boolean started,resolving,cached;
        final Runnable timeout=()->finish(status(resolving?"geocode_failed":"timeout"));
        final Runnable fallback=()->{
            if(current!=this || resolving || !resumed)return;
            Location best=recent();
            if(best!=null){cached=true;resolve(best);}
        };
        LocationManager manager;
        LocationListener listener;
        CancellationSignal signal;
        Lookup(int id,Locale locale){this.id=id;this.locale=locale;}

        @SuppressWarnings("deprecation")
        void start(){
            if(this!=current || started || !resumed)return;
            started=true;
            try {
                if(!granted()){finish(status("denied"));return;}
                manager=activity.getSystemService(LocationManager.class);
                if(manager==null || !manager.isLocationEnabled()){finish(status("disabled"));return;}
                boolean network=manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
                boolean fused=Build.VERSION.SDK_INT>=31 && manager.isProviderEnabled(LocationManager.FUSED_PROVIDER);
                if(!network && !fused){finish(status("unavailable"));return;}
                // Some OEM providers update the last known fix without answering a one-shot request.
                Location best=recent();
                if(best!=null && age(best)<120000){cached=true;resolve(best);return;}
                ui.postDelayed(fallback,3000);
                ui.postDelayed(fallback,8000);
                ui.postDelayed(timeout,15000);
                if(Build.VERSION.SDK_INT>=30){
                    signal=new CancellationSignal();
                    if(fused)manager.getCurrentLocation(LocationManager.FUSED_PROVIDER,signal,activity.getMainExecutor(),this::resolve);
                    if(network)manager.getCurrentLocation(LocationManager.NETWORK_PROVIDER,networkSignal,activity.getMainExecutor(),this::resolve);
                } else {
                    listener=new LocationListener(){
                        @Override public void onLocationChanged(Location value){resolve(value);}
                        @Override public void onProviderDisabled(String provider){finish(status("disabled"));}
                        @Override public void onProviderEnabled(String provider){}
                        @Override public void onStatusChanged(String p,int status,Bundle extras){}
                    };
                    manager.requestSingleUpdate(LocationManager.NETWORK_PROVIDER,listener,Looper.getMainLooper());
                }
            } catch(SecurityException e){finish(status("denied"));}
            catch(RuntimeException e){finish(status("unavailable"));}
        }

        final CancellationSignal networkSignal=new CancellationSignal();
        long age(Location fix){
            return SystemClock.elapsedRealtime()-fix.getElapsedRealtimeNanos()/1000000L;
        }
        Location recent(){
            if(!granted())return null;
            Location best=null;
            for(String provider:new String[]{LocationManager.NETWORK_PROVIDER,LocationManager.PASSIVE_PROVIDER,"fused"}){
                try {
                    if(!manager.isProviderEnabled(provider))continue;
                    Location fix=manager.getLastKnownLocation(provider);
                    if(fix==null || age(fix)<0 || age(fix)>600000)continue;
                    if(best==null || fix.getElapsedRealtimeNanos()>best.getElapsedRealtimeNanos())best=fix;
                }catch(RuntimeException ignored){}
            }
            return best;
        }
        void stopProviders(){
            ui.removeCallbacks(fallback);
            if(signal!=null)signal.cancel();
            networkSignal.cancel();
            if(listener!=null){
                try {manager.removeUpdates(listener);} catch(RuntimeException ignored){}
                listener=null;
            }
        }
        @SuppressWarnings("deprecation")
        void resolve(Location fix){
            if(this!=current || !resumed || resolving)return;
            if(!granted()){finish(status("denied"));return;}
            if(fix==null || age(fix)>600000 || age(fix)<0)return;
            resolving=true;
            stopProviders();
            ui.removeCallbacks(timeout);
            ui.postDelayed(timeout,12000);
            try {
                Geocoder coder=new Geocoder(activity.getApplicationContext(),locale);
                double lat=fix.getLatitude(),lon=fix.getLongitude();
                if(Build.VERSION.SDK_INT>=33){
                    coder.getFromLocation(lat,lon,1,new Geocoder.GeocodeListener(){
                        @Override public void onGeocode(List<Address> places){resolved(places);}
                        @Override public void onError(String message){resolved(null);}
                    });
                }else{
                    worker.execute(()->{
                        try { resolved(coder.getFromLocation(lat,lon,1)); }
                        catch(Exception error){resolved(null);}
                    });
                }
            } catch(RuntimeException error){finish(status("geocode_failed"));}
        }
        void resolved(List<Address> places){
            ui.post(()->{
                if(current!=this || !resumed)return;
                if(!granted() || places==null || places.isEmpty() || places.get(0)==null){
                    finish(status("geocode_failed"));return;
                }
                Address area=places.get(0);
                try {
                    finish(status("ok").put("cached",cached).put("country",area.getCountryCode())
                        .put("province",area.getAdminArea()).put("city",area.getLocality())
                        .put("county",area.getSubAdminArea()));
                }catch(JSONException e){finish(status("unavailable"));}
            });
        }
        void finish(JSONObject value){
            if(current!=this)return;
            current=null;
            ui.removeCallbacks(timeout);
            stopProviders();
            deliver.accept(id,value);
        }
    }
}
