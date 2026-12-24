package one.matrixai.mobile;

import java.io.*;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.function.LongConsumer;

final class UpdateTransfer {
    static boolean trustedRedirect(URL url) {
        String host = url.getHost();
        return "https".equals(url.getProtocol()) && url.getUserInfo() == null
            && (url.getPort() == -1 || url.getPort() == 443)
            && ("release-assets.githubusercontent.com".equals(host) || "objects.githubusercontent.com".equals(host));
    }

    static void copy(InputStream in, OutputStream out, Updates.Asset expected, LongConsumer progress) throws Exception {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[65536];
        long count = 0;
        int n;
        while ((n = in.read(buffer)) != -1) {
            count += n;
            if (count > expected.size) throw new IOException("Unexpected length");
            progress.accept(count);
            sha.update(buffer, 0, n);
            if (out != null) out.write(buffer, 0, n);
        }
        StringBuilder actual = new StringBuilder();
        for (byte b : sha.digest()) actual.append(String.format(Locale.ROOT, "%02x", b & 255));
        if (count != expected.size || !expected.digest.equals(actual.toString())) throw new IOException("Invalid APK");
    }
}
