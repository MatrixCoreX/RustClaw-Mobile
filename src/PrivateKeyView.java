package one.matrixai.mobile;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.os.SystemClock;
import android.view.ActionMode;
import android.view.Menu;
import android.view.MenuItem;
import android.view.textclassifier.TextClassifier;
import android.widget.TextView;
import java.util.UUID;

/** Copy only on a direct action in the protected native view. Never read clipboard text. */
final class PrivateKeyView extends TextView {
    private static final String MARKER="local.wallet.clip";
    private static final Handler handler=new Handler(Looper.getMainLooper());
    private static BackupWindow pendingClip;
    final BackupWindow lifetime=new BackupWindow(SystemClock.elapsedRealtime());
    private final TextView feedback;
    private final boolean zh;

    PrivateKeyView(Context context,String backup,TextView feedback,boolean zh){
        super(context);
        this.feedback=feedback;
        this.zh=zh;
        setText(backup);
        setTextIsSelectable(true);
        setTextClassifier(TextClassifier.NO_OP);
        setCustomSelectionActionModeCallback(new ActionMode.Callback(){
            public boolean onCreateActionMode(ActionMode mode,Menu menu){return onPrepareActionMode(mode,menu);}
            public boolean onPrepareActionMode(ActionMode mode,Menu menu){
                for(int i=menu.size()-1;i>=0;i--){
                    MenuItem item=menu.getItem(i);
                    int id=item.getItemId();
                    if(id!=android.R.id.selectAll && id!=android.R.id.copy)item.setVisible(false);
                }
                return true;
            }
            public boolean onActionItemClicked(ActionMode mode,MenuItem item){
                if(item.getItemId()==android.R.id.selectAll)return false;
                if(item.getItemId()==android.R.id.copy)onTextContextMenuItem(android.R.id.copy);
                mode.finish();
                return true;
            }
            public void onDestroyActionMode(ActionMode mode){}
        });
    }

    @Override public boolean onTextContextMenuItem(int id){
        if(id==android.R.id.selectAll)return super.onTextContextMenuItem(id);
        if(id!=android.R.id.copy)return false;
        int a=getSelectionStart(),b=getSelectionEnd();
        if(a>=0 && b>=0 && a!=b)copy(Math.min(a,b),Math.max(a,b));
        return true;
    }
    void copyAll(){copy(0,length());}
    private void copy(int start,int end){
        if(!isShown() || lifetime.secondsLeft(SystemClock.elapsedRealtime())==0 || start>=end || end>length())return;
        Context app=getContext().getApplicationContext();
        feedback.setVisibility(VISIBLE);
        try {
            ClipboardManager clipboard=app.getSystemService(ClipboardManager.class);
            ClipData clip=ClipData.newPlainText("",getText().subSequence(start,end).toString());
            PersistableBundle flags=new PersistableBundle();
            flags.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE,true);
            String token=UUID.randomUUID().toString();
            flags.putString(MARKER,token);
            clip.getDescription().setExtras(flags);
            clipboard.setPrimaryClip(clip);
            pendingClip=new BackupWindow(SystemClock.elapsedRealtime(),token);
            handler.postDelayed(()->clearExpired(app),BackupWindow.DURATION_MS);
            boolean all=start==0 && end==length();
            feedback.setText(zh ? (all?"已复制完整私钥":"已复制选中部分") : (all?"Full key copied":"Selection copied"));
        }catch(RuntimeException e){
            feedback.setText(zh?"复制失败，请手抄备份":"Copy failed. Write the key down instead.");
        }
    }
    static void clearExpired(Context context){
        long now=SystemClock.elapsedRealtime();
        if(pendingClip==null || pendingClip.secondsLeft(now)>0)return;
        try {
            ClipboardManager clipboard=context.getSystemService(ClipboardManager.class);
            ClipDescription description=clipboard.getPrimaryClipDescription();
            // Some devices deny clipboard access until the activity regains focus.
            if(description==null)return;
            PersistableBundle extras=description.getExtras();
            if(extras!=null && pendingClip.canClear(now,extras.getString(MARKER)))clipboard.clearPrimaryClip();
            pendingClip=null;
        }catch(RuntimeException ignored){}
    }
}
