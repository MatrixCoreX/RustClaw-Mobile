package one.matrixai.mobile;

import android.app.Activity;
import android.app.Dialog;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Native sheets share the app palette. Sensitive fields never enter the WebView. */
final class AppSheet extends Dialog {
    private final LinearLayout body;
    private final int ink,muted,accent,onAccent,soft,edge;
    private final float density;

    AppSheet(Activity host,String title) { this(host,title,new Appearance(host)); }
    private AppSheet(Activity host,String title,Appearance look) {
        super(host,look.dark ? android.R.style.Theme_Material_Dialog_NoActionBar :
            android.R.style.Theme_Material_Light_Dialog_NoActionBar);
        density=host.getResources().getDisplayMetrics().density;
        boolean classic="classic".equals(look.palette);
        int surface=look.dark ? (classic?0xff1d2327:0xff181d27) : (classic?0xffffffff:0xfff2f2f7);
        ink=look.dark ? 0xfff6f5f1 : 0xff172320;
        muted=look.dark ? 0xffb8c0ca : 0xff51606a;
        accent=look.dark ? (classic?0xffa2e7c9:0xffff8a4c) : (classic?0xff10624f:0xff0068d8);
        onAccent=look.dark ? 0xff171b1f : Color.WHITE;
        soft=look.dark ? (classic?0xff273c36:0xff252c39) : (classic?0xffe7f3ee:0xffe4ebf7);
        edge=look.dark?0xff414958:0xffd3dbe4;
        Window w=getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_SECURE|WindowManager.LayoutParams.FLAG_DIM_BEHIND);
        w.setDimAmount(.54f);
        w.setGravity(Gravity.BOTTOM);
        w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        if (Build.VERSION.SDK_INT>=31) w.setHideOverlayWindows(true);
        View root=w.getDecorView();
        root.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if (Build.VERSION.SDK_INT>=29) root.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
        root.setFilterTouchesWhenObscured(true);
        ScrollView scroll=new ScrollView(getContext());
        scroll.setPadding(dp(10),dp(16),dp(10),dp(10));
        scroll.setClipToPadding(true);
        scroll.setVerticalScrollBarEnabled(false);
        body=new LinearLayout(getContext());
        body.setOrientation(LinearLayout.VERTICAL);
        body.setBackground(shape(surface,24,true));
        body.setPadding(dp(20),dp(12),dp(20),dp(18));
        scroll.addView(body);
        View grip=new View(getContext());
        grip.setBackground(shape(edge,3,false));
        LinearLayout.LayoutParams bar=new LinearLayout.LayoutParams(dp(34),dp(4));
        bar.gravity=Gravity.CENTER_HORIZONTAL;
        body.addView(grip,bar);
        TextView heading=label(title,20,ink);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setAccessibilityHeading(true);
        super.setTitle(title);
        setContentView(scroll);
        setCanceledOnTouchOutside(true);
    }
    @Override public void show() {
        super.show();
        getWindow().setLayout(Math.min(dp(552),getContext().getResources().getDisplayMetrics().widthPixels),
            WindowManager.LayoutParams.WRAP_CONTENT);
    }
    private int dp(int n){return Math.round(density*n);}
    private GradientDrawable shape(int color,int radius,boolean stroke){
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(color);
        bg.setCornerRadius(dp(radius));
        if (stroke) bg.setStroke(1,edge);
        return bg;
    }
    private void add(View item){
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);
        p.topMargin=dp(12);
        item.setFilterTouchesWhenObscured(true);
        body.addView(item,p);
    }
    private TextView label(String text,int size,int color){
        TextView label=new TextView(getContext());
        label.setTextSize(size);
        label.setTextColor(color);
        label.setText(text);
        label.setLineSpacing(0,1.2f);
        add(label);
        return label;
    }
    TextView note(String text){ return label(text,14,muted); }
    TextView timerBadge(){
        TextView timer=label("",13,accent);
        timer.setTypeface(Typeface.DEFAULT_BOLD);
        timer.setBackground(shape(soft,12,false));
        timer.setPadding(dp(10),dp(5),dp(10),dp(5));
        timer.getLayoutParams().width=LinearLayout.LayoutParams.WRAP_CONTENT;
        return timer;
    }
    void feedback(TextView text){
        text.setTextColor(accent);
        text.setTextSize(14);
        text.setGravity(Gravity.CENTER);
        text.setVisibility(View.GONE);
        text.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        add(text);
    }
    void field(TextView value){
        value.setSaveEnabled(false);
        value.setTextColor(ink);
        value.setTextSize(16);
        value.setHighlightColor((accent & 0x00ffffff)|0x66000000);
        value.setPadding(dp(14),dp(14),dp(14),dp(14));
        value.setBackground(shape(soft,14,true));
        value.setLineSpacing(0,1.22f);
        if (value instanceof EditText) value.setHintTextColor(muted);
        else value.setTypeface(Typeface.MONOSPACE);
        add(value);
    }
    Button button(String text,boolean primary,Runnable action){
        Button b=new Button(getContext());
        b.setText(text);
        b.setTextSize(15);
        b.setAllCaps(false);
        b.setTextColor(primary ? onAccent : accent);
        b.setMinHeight(dp(48));
        b.setPadding(dp(12),dp(10),dp(12),dp(10));
        b.setStateListAnimator(null);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33777777),
            shape(primary?accent:soft,14,false),null));
        b.setOnClickListener(view->action.run());
        add(b);
        return b;
    }
    void cancelButton(){
        button(getContext().getString(android.R.string.cancel),false,this::cancel);
    }
}
