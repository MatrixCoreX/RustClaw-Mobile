package one.matrixai.mobile;

import java.util.Locale;

/** Coarse device capabilities only. These signals never count as a hardware proof. */
final class RewardAssessment {
    static final String BLOCKED = "设备环境不符合奖励要求，请在实体手机上使用官方安装包。";
    static final String INCOMPLETE = "未能确认本机安全密钥或硬件功能。请更新系统后重试，保留应用数据。";

    private static String norm(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
    }

    static boolean virtualDevice(String hardware, String model, String product, String fingerprint) {
        String board = norm(hardware), device = norm(model), build = norm(product);
        if (board.equals("goldfish") || board.equals("ranchu") || board.startsWith("cutf_cvm") ||
            board.startsWith("cuttlefish") || build.startsWith("sdk_gphone") || build.startsWith("aosp_cf_")) return true;
        if (device.startsWith("android sdk built for ") || device.equals("google_sdk")) return true;
        return norm(fingerprint).startsWith("generic") &&
            (build.startsWith("sdk_") || build.equals("sdk") || device.contains("emulator"));
    }

    static String signals(boolean official,boolean virtual,boolean secure,boolean touch,
                          boolean camera,boolean motion,boolean phone) {
        if (!official || virtual || !secure || !touch || !(camera || motion || phone)) return null;
        return "1011" + (camera?"1":"0") + (motion?"1":"0") + (phone?"1":"0");
    }

    static String statement(String taskId, String challenge, String signals) {
        return "android-reward-assessment-v1\n" + taskId + "\n" + challenge + "\n" + signals;
    }
}
