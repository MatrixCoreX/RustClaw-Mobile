package one.matrixai.mobile;

public final class RewardAssessmentTest {
    private static void check(boolean result){ if(!result)throw new AssertionError(); }
    public static void main(String[] args){
        check(!RewardAssessment.virtualDevice("kirin990","ANA-AN00","ANA","HUAWEI/ANA/release-keys"));
        check(!RewardAssessment.virtualDevice("qcom","Phone","generic","generic/release-keys"));
        check(RewardAssessment.virtualDevice("RANCHU","Phone","mobile","unknown"));
        check(RewardAssessment.virtualDevice("goldfish","","",""));
        check(RewardAssessment.virtualDevice("other","Phone","sdk_gphone64_arm64","unknown"));
        check(RewardAssessment.virtualDevice("other","Phone","aosp_cf_x86_64","unknown"));
        check(RewardAssessment.virtualDevice("other","Emulator","other","generic/"));
        check("1011100".equals(RewardAssessment.signals(true,false,true,true,true,false,false)));
        check("1011010".equals(RewardAssessment.signals(true,false,true,true,false,true,false)));
        check("1011001".equals(RewardAssessment.signals(true,false,true,true,false,false,true)));
        check(RewardAssessment.signals(false,false,true,true,true,true,true)==null);
        check(RewardAssessment.signals(true,true,true,true,true,true,true)==null);
        check(RewardAssessment.signals(true,false,false,true,true,true,true)==null);
        check(RewardAssessment.signals(true,false,true,false,true,true,true)==null);
        check(RewardAssessment.signals(true,false,true,true,false,false,false)==null);
        check(RewardAssessment.statement("task","challenge","1011100").equals(
            "android-reward-assessment-v1\ntask\nchallenge\n1011100"));
    }
}
