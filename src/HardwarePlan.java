package one.matrixai.mobile;

import java.security.GeneralSecurityException;
import java.util.Locale;

/** No model whitelist. Names are a local hint for SDK discovery, never proof of trust. */
final class HardwarePlan {
    static final class Missing extends GeneralSecurityException {
        Missing(Throwable cause){super(cause);}
        Missing(){super();}
    }
    interface Generate { void run(boolean strongBox) throws Exception; }

    static void generate(boolean hasBox,Generate key) throws Exception {
        try {key.run(false);return;}
        catch(Missing first){
            if(!hasBox)throw first;
            try {key.run(true);}
            catch(Missing second){first.addSuppressed(second);throw first;}
        }
    }

    static boolean miFamily(String brand,String manufacturer) {
        for(String value:new String[]{brand,manufacturer}){
            if(value==null)continue;
            switch(value.trim().toLowerCase(Locale.ROOT)){
            case "xiaomi": case "redmi": case "poco": case "mi": case "小米": case "红米":
                return true;
            }
        }
        return false;
    }
}
