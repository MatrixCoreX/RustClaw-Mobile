package one.matrixai.mobile;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import java.security.MessageDigest;
import org.json.JSONObject;

/** Local screening for the ordinary software reward tier. No model or sensor data leaves the phone. */
final class RewardPhone {
    // Public release certificate, also published in INSTALL.md. This local check
    // is only a screening signal, not a server-authenticated app identity.
    private static final String RELEASE_CERT = "fa2bcb0dc4e57482cc3a0a4544668101ed4843b04be0ab968b820c01c6f179f2";

    static void screen() throws Client.Warning {
        if (RewardAssessment.virtualDevice(Build.HARDWARE,Build.MODEL,Build.PRODUCT,Build.FINGERPRINT))
            throw new Client.Warning(RewardAssessment.BLOCKED);
    }

    static JSONObject assess(Context app,Identity chip,JSONObject task) throws Exception {
        screen();
        PackageManager pm=app.getPackageManager();
        android.content.pm.SigningInfo signed=pm.getPackageInfo(app.getPackageName(),
            PackageManager.GET_SIGNING_CERTIFICATES).signingInfo;
        android.content.pm.Signature[] certs=signed==null?null:signed.getApkContentsSigners();
        boolean official=certs!=null && certs.length==1 &&
            (app.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)==0 &&
            RELEASE_CERT.equals(ProviderEvidence.hex(MessageDigest.getInstance("SHA-256").digest(certs[0].toByteArray())));
        if (!official) throw new Client.Warning(RewardAssessment.BLOCKED);
        String signals=RewardAssessment.signals(official,false,chip.secureDeviceKey(),
            pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN),
            pm.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY),
            pm.hasSystemFeature(PackageManager.FEATURE_SENSOR_ACCELEROMETER),
            pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY));
        if (signals==null) throw new Client.Warning(RewardAssessment.INCOMPLETE);
        String msg=RewardAssessment.statement(task.getString("task_id"),task.getString("challenge"),signals);
        return new JSONObject().put("version",1).put("signals",signals).put("signature",chip.sign(msg));
    }
}
