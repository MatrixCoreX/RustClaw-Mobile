package one.matrixai.mobile;

import java.util.Locale;

// The same resolver is used by the WebView, local errors and background notifications.
public final class LanguageTest {
    private static void check(String mode, String tag, String expected) {
        String actual=UiText.resolveLanguage(mode, Locale.forLanguageTag(tag));
        if (!expected.equals(actual)) throw new AssertionError(mode + " / " + tag + " → " + actual);
    }
    public static void main(String[] args) {
        for (String tag : new String[]{"zh","zh-CN","zh-Hans-SG","zh-Hant-TW","zh-HK","zh-MO"}) {
            check("system",tag,"zh");
            check("en",tag,"en");
        }
        for (String tag : new String[]{"en-US","fr-FR","ar","ja-JP","ko-KR","de-DE","en-CN","und"}) {
            check("system",tag,"en");
            check("zh",tag,"zh");
        }
        System.out.println("Primary locale and manual language overrides passed");
    }
}
