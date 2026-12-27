package one.matrixai.mobile;

/** A view or clipboard lifetime. Never holds private key material. */
final class BackupWindow {
    static final long DURATION_MS = 60000L;
    private final long until;
    private final String marker;
    BackupWindow(long start) { this(start,null); }
    BackupWindow(long start,String marker) {
        this.until=start+DURATION_MS;
        this.marker=marker;
    }
    long secondsLeft(long now) { return Math.max(0L, (until-now+999L)/1000L); }
    boolean canClear(long now,String currentMarker) {
        return now>=until && marker!=null && marker.equals(currentMarker);
    }
}
