package one.matrixai.mobile;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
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
        return ParcelFileDescriptor.open(resolve(uri), ParcelFileDescriptor.MODE_READ_ONLY);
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
