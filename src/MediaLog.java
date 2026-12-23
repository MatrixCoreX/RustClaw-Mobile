package one.matrixai.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Installation-local activity, not a billing record. No full links, device IDs or signatures. */
final class MediaLog {
    private static final int LIMIT=50;
    private static String active;
    private static SharedPreferences prefs(Context context){
        return context.getSharedPreferences("media_activity",0);
    }
    private static JSONArray read(Context context) throws Exception {
        return new JSONArray(prefs(context).getString("recent","[]"));
    }
    private static void store(Context context,JSONArray rows) throws Exception {
        if(!prefs(context).edit().putString("recent",rows.toString()).commit())
            throw new java.io.IOException("media history unavailable");
    }
    static synchronized void begin(Context context,String id,String site,boolean admin) throws Exception {
        JSONArray previous=read(context), next=new JSONArray();
        next.put(new JSONObject().put("id",id).put("at",System.currentTimeMillis()/1000)
            .put("site",site).put("admin",admin).put("status","running"));
        for(int i=0;i<previous.length() && i<LIMIT-1;i++)next.put(previous.getJSONObject(i));
        store(context,next);
        active=id;
    }
    static synchronized void finish(Context context,String id,String status,int saved,long received) throws Exception {
        try{
            JSONArray rows=read(context);
            JSONObject first=rows.getJSONObject(0);
            if(!id.equals(first.getString("id")))throw new IllegalStateException();
            first.put("status",status).put("saved",saved).put("received",received);
            store(context,rows);
        }finally{active=null;}
    }
    static synchronized JSONArray list(Context context) throws Exception {
        JSONArray rows=read(context);
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);
            String id=row.getString("id");
            row.remove("id");
            if("running".equals(row.getString("status")) && !id.equals(active))row.put("status","interrupted");
        }
        return rows;
    }
}
