package one.matrixai.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Typeface;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** A native loading and recovery screen, usable even if no JavaScript can run. */
final class StartupPanel {
    private final Activity host;
    private final FrameLayout root;
    private final ScrollView panel;
    private final LinearLayout content;
    private final boolean zh, dark;
    private final Runnable retry;
    private final Runnable timeout=()->failed(false);
    private boolean ready, showingHelp, disposed;

    StartupPanel(Activity host,FrameLayout root,Runnable retry) {
        this.host=host;
        this.root=root;
        this.retry=retry;
        zh="zh".equals(UiText.language(host));
        dark=new Appearance(host).dark;
        panel=new ScrollView(host);
        panel.setFillViewport(true);
        panel.setBackgroundColor(dark?0xff12161f:0xfff2f2f7);
        panel.setClickable(true);
        content=new LinearLayout(host);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);
        content.setPadding(dp(26),dp(28),dp(26),dp(28));
        panel.addView(content);
        text(t("正在打开…","Opening…"),false);
        root.addView(panel);
        panel.postDelayed(timeout,10000);
    }

    private int dp(int value){return Math.round(value*host.getResources().getDisplayMetrics().density);}
    private String t(String cn,String en){return zh?cn:en;}
    private void text(String label,boolean heading) {
        TextView row=new TextView(host);
        row.setText(label);
        row.setTextSize(heading?21:15);
        row.setTextColor(heading?(dark?0xfffafafa:0xff171b1f):(dark?0xffc2c9d4:0xff4f5965));
        if(heading)row.setTypeface(Typeface.DEFAULT_BOLD);
        row.setGravity(Gravity.CENTER);
        row.setLineSpacing(0,1.25f);
        row.setPadding(0,dp(7),0,dp(8));
        content.addView(row);
    }
    private void button(String label,Runnable action) {
        Button button=new Button(host);
        button.setText(label);
        button.setAllCaps(false);
        button.setMinHeight(dp(48));
        button.setFilterTouchesWhenObscured(true);
        button.setOnClickListener(v->{if(!disposed && showingHelp)action.run();});
        content.addView(button,new LinearLayout.LayoutParams(-1,-2));
    }
    // A late successful first frame can still dismiss a timeout.
    void rendered() {
        if(disposed)return;
        ready=true;
        showingHelp=false;
        panel.removeCallbacks(timeout);
        root.removeView(panel);
    }
    void failed(boolean rendererGone) {
        if(disposed || showingHelp || (ready && !rendererGone))return;
        ready=false;
        showingHelp=true;
        panel.removeCallbacks(timeout);
        content.removeAllViews();
        text(t("暂时无法显示页面","Unable to display the page"),true);
        String version="";
        try {
            PackageInfo info=WebView.getCurrentWebViewPackage();
            if(info!=null && info.versionName!=null)version="WebView "+info.versionName;
        } catch(RuntimeException | LinkageError ignored){}
        text(t("请先重试。若仍无法打开，请通过系统更新或手机自带的软件商店更新 Android 系统 WebView，然后重启手机。",
               "Retry first. If the issue persists, update Android System WebView through system updates or your phone’s app store, then restart your phone."),false);
        text(t("请勿卸载应用或清除数据，以免丢失本机钱包。","Keep the app and its data to preserve your local wallets."),false);
        if(!version.isEmpty())text(version,false);
        button(t("用兼容显示模式重试","Retry in compatibility mode"),retry);
        button(t("打开系统设置","Open system settings"),()->{
            try{host.startActivity(new Intent(Settings.ACTION_SETTINGS));}
            catch(RuntimeException ignored){text(t("请手动打开系统设置。","Open Settings on your phone."),false);}
        });
        if(panel.getParent()==null)root.addView(panel);
    }
    boolean showingHelp(){return showingHelp;}
    void dispose(){disposed=true;panel.removeCallbacks(timeout);}
}
