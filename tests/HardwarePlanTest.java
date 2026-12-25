package one.matrixai.mobile;

import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;

public class HardwarePlanTest {
    static void check(boolean v){if(!v)throw new AssertionError();}
    static void routes(boolean box)throws Exception{
        List<Boolean> steps=new ArrayList<>();
        HardwarePlan.generate(box,steps::add);
        check(steps.equals(Arrays.asList(false)));
        steps.clear();
        try{
            HardwarePlan.generate(box,b->{steps.add(b);if(!b)throw new HardwarePlan.Missing();});
            check(box);
        }catch(HardwarePlan.Missing e){check(!box);}
        check(steps.equals(box?Arrays.asList(false,true):Arrays.asList(false)));
        steps.clear();
        try{
            HardwarePlan.generate(box,b->{steps.add(b);throw new GeneralSecurityException();});
            throw new AssertionError();
        }catch(GeneralSecurityException expected){check(steps.equals(Arrays.asList(false)));}
    }
    public static void main(String[] args)throws Exception{
        routes(false);routes(true);
        check(HardwarePlan.miFamily("POCO","unknown") && HardwarePlan.miFamily(null," Xiaomi "));
        check(!HardwarePlan.miFamily("mi-phone","unlisted"));
        check(!HardwarePlan.miFamily(null,null));
        if(args.length>0){
            var input=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));
            int n=0,mi=0;
            for(String line;(line=input.readLine())!=null;){
                String[] fields=line.split("\\t",-1);
                check(fields.length==2);
                if(HardwarePlan.miFamily(fields[0],""))mi++;
                routes(false);routes(true);n++;
            }
            System.out.println("Catalog rows="+n+" Mi family labels="+mi);
        }
        System.out.println("Automatic hardware selection and hard denial checks passed");
    }
}
