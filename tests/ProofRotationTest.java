package one.matrixai.mobile;

import java.security.GeneralSecurityException;

public final class ProofRotationTest {
    static class Fake implements ProofRotation.Keys<String> {
        String trace="";
        boolean network, permanent, badSign;
        public void generate(String key) throws Exception {
            trace+="create:"+key+" ";
            if(network || permanent)throw new GeneralSecurityException();
        }
        public boolean provisioningOffline(Exception e){return network;}
        public String sign(String key,boolean backup) throws Exception {
            trace+=(backup?"backup:":"sign:")+key+" ";
            if(badSign)throw new GeneralSecurityException();
            return key;
        }
        public void commit(String key){trace+="save:"+key;}
        void test(String current,String old,boolean present,String expected,boolean denial) throws Exception {
            trace="";
            try{
                ProofRotation.run("a",current,old,"new.37",present,this);
                if(denial)throw new AssertionError("unexpected proof");
            }catch(GeneralSecurityException e){if(!denial)throw e;}
            if(!trace.equals(expected))throw new AssertionError(trace);
        }
    }
    public static void main(String[] args)throws Exception{
        Fake f=new Fake();
        f.test("a","",false,"create:a.b sign:a.b save:a.b",false);
        f.test("a","new.37",true,"sign:a ",false);
        f.test("a.b","old.37",true,"create:a sign:a save:a",false);
        f.badSign=true;
        f.test("a","old.37",true,"create:a.b sign:a.b ",true);
        f.badSign=false;f.network=true;
        f.test("a","old.37",true,"create:a.b backup:a ",false);
        f.test("a.b","old.37",true,"create:a backup:a.b ",false);
        f.test("a","old.36",true,"create:a.b ",true);
        f.test("a","old.37",false,"create:a.b ",true);
        f.test("a","",false,"create:a.b ",true);
        f.test("unexpected","old.37",true,"",true);
        f.network=false;f.permanent=true;
        f.test("a","old.37",true,"create:a.b ",true);
        if(!ProofRotation.message(true,"b","c").equals("android-continuity-v1\nb\nc") ||
           !ProofRotation.message(false,"b","c").equals("android-request-v1\nb\nc"))throw new AssertionError();
        System.out.println("Attestation key rotation and offline recovery checks passed");
    }
}
