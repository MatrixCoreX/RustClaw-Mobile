package one.matrixai.mobile;

import java.net.URI;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** User-entered text only. This is never used by the exported receiver or the model. */
final class LocalShare {
    private static final Pattern LINK=Pattern.compile("(?i)https://[^\\s<>\"，。！？、【】《》“”]+");
    static URI parse(String message) {
        if(message==null || message.length()>16000 || message.contains("MEDIA1."))return null;
        Matcher links=LINK.matcher(message);
        URI share=null;
        int count=0;
        while(links.find()){
            count++;
            String text=links.group();
            int end=text.indexOf('#');
            if(end<0)end=text.length();
            while(end>0 && ").,;!?】］」』）'".indexOf(text.charAt(end-1))>=0)end--;
            try{
                URI uri=URI.create(text.substring(0,end));
                MediaTask.Source.from(uri);
                if(uri.getPath().length()>1)share=uri;
            }catch(IllegalArgumentException ignored){}
        }
        if(count>1 && share!=null)throw new IllegalArgumentException();
        return share;
    }
    static String inspect(String message) {
        if(message!=null && message.contains("MEDIA1."))return "invitation";
        try{
            URI uri=parse(message);
            return uri==null?"":uri.getHost();
        }catch(IllegalArgumentException e){return "multiple";}
    }
}
