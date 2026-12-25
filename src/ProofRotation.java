package one.matrixai.mobile;

import java.security.GeneralSecurityException;

/** Keep the committed key until a complete replacement has been generated and used. */
final class ProofRotation {
    static final String CONTINUITY = "c1.";
    static String message(boolean continuity,String binding,String task) {
        return (continuity?"android-continuity-v1\n":"android-request-v1\n")+binding+"\n"+task;
    }

    interface Keys<T> {
        void generate(String alias) throws Exception;
        boolean provisioningOffline(Exception failure);
        T sign(String alias,boolean continuity) throws Exception;
        void commit(String alias) throws Exception;
    }

    static <T> T run(String base,String current,String previous,String generation,boolean present,
                     Keys<T> keys) throws Exception {
        if(!base.equals(current) && !(base+".b").equals(current))throw new GeneralSecurityException();
        if(present && generation.equals(previous))return keys.sign(current,false);
        String next=base.equals(current)?base+".b":base;
        try {
            keys.generate(next);
        } catch(Exception ex) {
            // A fresh install, upgrade, rejected proof or permanent failure cannot use this route.
            int split=generation.lastIndexOf('.');
            if(!present || split<=0 || previous.length()!=generation.length() ||
               !previous.endsWith(generation.substring(split)) || !keys.provisioningOffline(ex))throw ex;
            return keys.sign(current,true);
        }
        T result=keys.sign(next,false);
        keys.commit(next);
        return result;
    }
}
