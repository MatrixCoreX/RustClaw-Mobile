package one.matrixai.mobile;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;

/** Public addresses only. Slot zero is the original encrypted wallet, even after switching. */
final class WalletAccounts {
    private final List<String> owners = new ArrayList<>();

    WalletAccounts(String index, String active) throws Exception {
        if (index.isEmpty()) {
            if (!active.isEmpty()) add(active);
        } else {
            JSONArray saved=new JSONArray(index);
            for (int i=0;i<saved.length();i++) {
                if (add(saved.getString(i))!=i) throw new SecurityException();
            }
            slot(active);
        }
    }
    int add(String owner) {
        if (!owner.matches("[1-9A-HJ-NP-Za-km-z]{48,52}")) throw new IllegalArgumentException();
        if (!owners.contains(owner)) owners.add(owner);
        return owners.indexOf(owner);
    }
    boolean contains(String owner) { return owners.contains(owner); }
    String slot(String owner) {
        int i=owners.indexOf(owner);
        if (i<0) throw new SecurityException();
        return i==0 ? "wallet" : "wallet."+i;
    }
    JSONArray addresses() { return new JSONArray(owners); }
}
