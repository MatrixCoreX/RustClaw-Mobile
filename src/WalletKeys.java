package one.matrixai.mobile;

import java.math.BigInteger;
import java.security.SecureRandom;
import java.util.Arrays;
import org.bouncycastle.crypto.AsymmetricCipherKeyPair;
import org.bouncycastle.crypto.digests.RIPEMD160Digest;
import org.bouncycastle.crypto.ec.CustomNamedCurves;
import org.bouncycastle.crypto.generators.ECKeyPairGenerator;
import org.bouncycastle.crypto.params.*;
import org.bouncycastle.util.BigIntegers;
import org.bouncycastle.util.encoders.Hex;
import org.json.JSONObject;

/** Keep the existing K1 backup and public address formats entirely in the native wallet. */
final class WalletKeys {
    private static final String ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    private static final BigInteger BASE = BigInteger.valueOf(58);
    private static final ECDomainParameters DOMAIN =
        new ECDomainParameters(CustomNamedCurves.getByName("secp256k1"));

    private static String encode(byte[] raw) {
        RIPEMD160Digest hash = new RIPEMD160Digest();
        hash.update(raw, 0, raw.length);
        hash.update((byte)'K');
        hash.update((byte)'1');
        byte[] sum = new byte[hash.getDigestSize()];
        hash.doFinal(sum, 0);
        byte[] bytes = Arrays.copyOf(raw, raw.length + 4);
        System.arraycopy(sum, 0, bytes, raw.length, 4);
        BigInteger value = new BigInteger(1, bytes);
        StringBuilder digits = new StringBuilder();
        while (value.signum() > 0) {
            BigInteger[] parts = value.divideAndRemainder(BASE);
            digits.append(ALPHABET.charAt(parts[1].intValue()));
            value = parts[0];
        }
        for (byte b : bytes) {
            if (b != 0) break;
            digits.append('1');
        }
        Arrays.fill(bytes, (byte)0);
        return digits.reverse().toString();
    }

    static String backup(String secret) {
        if (!secret.matches("[a-f0-9]{64}")) throw new IllegalArgumentException();
        byte[] bytes = Hex.decode(secret);
        try { return encode(bytes); }
        finally { Arrays.fill(bytes, (byte)0); }
    }

    static String address(String secret) {
        if (!secret.matches("[a-f0-9]{64}")) throw new IllegalArgumentException();
        ECPrivateKeyParameters key = new ECPrivateKeyParameters(new BigInteger(secret, 16), DOMAIN);
        return encode(DOMAIN.getG().multiply(key.getD()).normalize().getEncoded(true));
    }

    private static String recover(String text) {
        if (text.length() < 36 || text.length() > 50) throw new IllegalArgumentException();
        BigInteger n = BigInteger.ZERO;
        for (int i = 0; i < text.length(); i++) {
            int digit = ALPHABET.indexOf(text.charAt(i));
            if (digit < 0) throw new IllegalArgumentException();
            n = n.multiply(BASE).add(BigInteger.valueOf(digit));
        }
        byte[] raw = BigIntegers.asUnsignedByteArray(36, n);
        byte[] key = Arrays.copyOf(raw, 32);
        try {
            if (!encode(key).equals(text)) throw new IllegalArgumentException();
            return Hex.toHexString(key);
        } finally {
            Arrays.fill(raw, (byte)0);
            Arrays.fill(key, (byte)0);
        }
    }

    static boolean containsBackup(String text) {
        java.util.regex.Matcher tokens = java.util.regex.Pattern.compile("[1-9A-HJ-NP-Za-km-z]+").matcher(text);
        while (tokens.find()) {
            int length=tokens.end()-tokens.start();
            if (length<36 || length>50) continue;
            try { recover(tokens.group()); return true; }
            catch (IllegalArgumentException ignored) {}
        }
        return false;
    }

    static JSONObject create(String input) throws Exception {
        String secret;
        if (input == null) {
            ECKeyPairGenerator generator = new ECKeyPairGenerator();
            generator.init(new ECKeyGenerationParameters(DOMAIN, new SecureRandom()));
            AsymmetricCipherKeyPair pair = generator.generateKeyPair();
            byte[] raw = BigIntegers.asUnsignedByteArray(32, ((ECPrivateKeyParameters)pair.getPrivate()).getD());
            try { secret = Hex.toHexString(raw); }
            finally { Arrays.fill(raw, (byte)0); }
        } else secret = recover(input.trim());
        return new JSONObject().put("secret",secret).put("pub",address(secret));
    }
}
