package one.matrixai.mobile;

public final class ProviderEvidenceTest {
    public static void main(String[] args)throws Exception{
        String pub="23".repeat(64), nonce="35".repeat(32);
        for(String source:new String[]{"xsof","hms"}){
            String b=ProviderEvidence.binding(source,"llm",pub,nonce,"test");
            String h=ProviderEvidence.hex(ProviderEvidence.digest(b));
            if(h.length()!=64 || h.equals(ProviderEvidence.hex(ProviderEvidence.digest(
                ProviderEvidence.binding(source,"heartbeat",pub,nonce,"test")))))throw new AssertionError();
            var result=ProviderEvidence.wrap(source,b,"evidence",input->{
                if(!input.startsWith(b+"\n"))throw new AssertionError();
                return "aa".repeat(64);
            });
            if(result.getJSONArray("chain").length()!=3 || !result.getString("signature").startsWith("s1.") ||
               result.getString("signature").length()>128 ||
               !result.getJSONArray("chain").getString(1).equals(source))throw new AssertionError();
            try{ProviderEvidence.wrap(source,b,"a".repeat(15801),v->"");throw new AssertionError();}
            catch(HardwarePlan.Missing expected){}
        }
        System.out.println("Vendor evidence framing and purpose isolation passed");
    }
}
