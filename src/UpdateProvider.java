package one.matrixai.mobile;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructStat;
import java.io.*;

/** One read-only URI, scoped to the verified release shared with Android's package installer. */
public final class UpdateProvider extends ContentProvider {
    static final String TYPE = "application/vnd.android.package-archive";
    static Uri uri(Context app, String digest) {
        return new Uri.Builder().scheme("content").authority(app.getPackageName() + ".updates")
            .appendPath(digest + ".apk").build();
    }
    private File resolve(Uri uri) {
        Context app = getContext();
        String sha = Updates.cache(app).getString("digest", "");
        if (sha.isEmpty() || !uri(app, sha).equals(uri)) throw new SecurityException();
        return UpdateDownload.file(app, sha);
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return TYPE; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new SecurityException();
        File file = resolve(uri);
        SharedPreferences prefs = Updates.cache(getContext());
        String digest = prefs.getString("verifiedDigest", "");
        if (!file.getName().equals(digest + ".apk")
                || !prefs.getString("verifiedVersion", "").equals(prefs.getString("latest", "")))
            throw new SecurityException();
        // Check the actual descriptor being handed to the installer. A later
        // pathname replacement cannot change the file under that descriptor.
        try {
            FileDescriptor fd = Os.open(file.getPath(), OsConstants.O_RDONLY | OsConstants.O_NOFOLLOW
                | OsConstants.O_NONBLOCK | OsConstants.O_CLOEXEC, 0);
            try {
                StructStat info = Os.fstat(fd);
                if (!OsConstants.S_ISREG(info.st_mode) || info.st_uid != android.os.Process.myUid()
                        || info.st_size <= 0 || info.st_size != prefs.getLong("bytes", 0))
                    throw new SecurityException();
                try (InputStream input = new ParcelFileDescriptor.AutoCloseInputStream(ParcelFileDescriptor.dup(fd))) {
                    UpdateTransfer.copy(input, null, new Updates.Asset("", info.st_size, digest), n -> {});
                }
                Os.lseek(fd, 0, OsConstants.SEEK_SET);
                return ParcelFileDescriptor.dup(fd);
            } finally { Os.close(fd); }
        } catch (Exception failure) {
            throw new FileNotFoundException("Verified update unavailable");
        }
    }
    @Override public Cursor query(Uri uri, String[] columns, String selection, String[] args, String sort) {
        File file = resolve(uri);
        if (columns == null) columns = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor result = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = result.newRow();
        for (String column : columns) {
            if (OpenableColumns.SIZE.equals(column)) row.add(file.length());
            else row.add(OpenableColumns.DISPLAY_NAME.equals(column) ? "update.apk" : null);
        }
        return result;
    }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
}
