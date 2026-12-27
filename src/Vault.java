package one.matrixai.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class Vault {
    private static final String ALIAS = "mobile.local.v1";
    private final SharedPreferences prefs;
    Vault(Context context) { prefs = context.getSharedPreferences("local", Context.MODE_PRIVATE); }

    private static synchronized SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey)store.getKey(ALIAS, null);
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setKeySize(256)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }

    private String encrypt(String name, String value) throws Exception {
        if (value.length() > 500000) throw new IllegalArgumentException("too_long");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key());
        c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        byte[] iv = c.getIV(), body = c.doFinal(value.getBytes(StandardCharsets.UTF_8));
        if (iv.length != 12) throw new IllegalStateException();
        byte[] bytes = Arrays.copyOf(iv, iv.length + body.length);
        System.arraycopy(body, 0, bytes, iv.length, body.length);
        return Base64.encodeToString(bytes, Base64.NO_WRAP);
    }

    void write(String name, String value) throws Exception {
        synchronized (Vault.class) {
            if (!prefs.edit().putString(name, encrypt(name, value)).commit())
                throw new IllegalStateException();
        }
    }

    WalletAccounts accounts() throws Exception {
        synchronized (Vault.class) {
            String active=read("owner");
            if (hasWallet()==active.isEmpty()) throw new SecurityException();
            return new WalletAccounts(read("walletIndex"), active);
        }
    }

    private SharedPreferences.Editor selection(String owner) throws Exception {
        return prefs.edit().putString("owner", encrypt("owner",owner))
            .putString("watchOnly", encrypt("watchOnly",""))
            .putString("address", encrypt("address",owner));
    }

    void selectWallet(String owner) throws Exception {
        synchronized (Vault.class) {
            if (!prefs.contains(accounts().slot(owner)) || !selection(owner).commit())
                throw new IllegalStateException();
        }
    }

    void saveWallet(String wallet, String owner) throws Exception {
        synchronized (Vault.class) {
            WalletAccounts list=accounts();
            if (list.contains(owner)) {
                selectWallet(owner);
                return;
            }
            list.add(owner);
            String slot=list.slot(owner);
            if (prefs.contains(slot) || !selection(owner)
                    .putString(slot, encrypt(slot,wallet))
                    .putString("walletIndex", encrypt("walletIndex",list.addresses().toString())).commit())
                throw new IllegalStateException();
        }
    }

    void finishRebind(String previous, String target) throws Exception {
        synchronized (Vault.class) {
            if (!previous.equals(read("bound")) || !target.equals(read("pendingBinding")) ||
                !accounts().contains(target) || !prefs.edit().putString("bound",encrypt("bound",target))
                    .remove("pendingBinding").remove("lastPulse").commit()) throw new SecurityException();
        }
    }

    String boundOwner() throws Exception {
        String bound=read("bound");
        return !bound.isEmpty() && accounts().contains(bound) ? bound : "";
    }

    boolean hasWallet() { return prefs.contains("wallet"); }

    String read(String name) throws Exception {
        String raw = prefs.getString(name, null);
        if (raw == null) return "";
        byte[] bytes = Base64.decode(raw, Base64.NO_WRAP);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, bytes, 0, 12));
        c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        return new String(c.doFinal(bytes, 12, bytes.length-12), StandardCharsets.UTF_8);
    }
}
