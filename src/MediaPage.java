package one.matrixai.mobile;

import java.net.URI;
import java.net.URLDecoder;
import java.util.*;
import java.util.regex.*;
import org.json.*;
import org.jsoup.Jsoup;
import org.jsoup.nodes.*;

/** Parse only public page metadata. Never evaluate page code, use a login or open a browser. */
final class MediaPage {
    static final int MAX_ITEMS=32;
    final MediaTask.Source source;
    final URI base;
    private final String id;
    private final Set<URI> videos=new LinkedHashSet<>(), photos=new LinkedHashSet<>();
    private int visited;
    private long durationMs;

    static final class Item {
        final URI url;
        final boolean video;
        final long durationMs;
        Item(URI url,boolean video){this(url,video,0);}
        Item(URI url,boolean video,long durationMs){ this.url=url; this.video=video; this.durationMs=durationMs; }
        boolean matchesDuration(long actualMs){
            return durationMs<=0 || actualMs>0 && Math.abs(actualMs-durationMs)<=Math.max(1000,durationMs/100);
        }
    }

    MediaPage(MediaTask.Source source, URI base) {
        if(!source.accepts(base,false))throw new IllegalArgumentException();
        this.source=source;
        this.base=base;
        Matcher m=Pattern.compile("/(?:explore|item|note|video|photo|short-video|article|status|detail|fw/photo)/([A-Za-z0-9_-]+)(?:/|$)").matcher(base.getPath());
        id=m.find()?m.group(1):"";
    }
    private URI url(String value) {
        if(value.isEmpty() || value.length()>8192)return null;
        try{
            URI uri=base.resolve(value.trim());
            if(source.accepts(uri,true) && !uri.equals(base))return uri;
        }catch(IllegalArgumentException ignored){}
        return null;
    }
    private static int score(URI uri) {
        String s=uri.toString().toLowerCase(Locale.ROOT);
        return s.contains("watermark=1") || s.contains("/playwm/") || s.contains("nd_wm") ? 0 : 1;
    }
    private void add(Set<URI> set,String candidate) {
        URI value=url(candidate);
        if(value!=null && set.size()<MAX_ITEMS)set.add(value);
    }
    private void variants(Object value,Set<URI> into,int depth) {
        if(value==null || depth>6 || into.size()>=MAX_ITEMS || ++visited>60000)return;
        if(value instanceof String)add(into,(String)value);
        if(value instanceof JSONArray){
            JSONArray a=(JSONArray)value;
            for(int i=0;i<Math.min(a.length(),MAX_ITEMS);i++)variants(a.opt(i),into,depth+1);
        }
        if(value instanceof JSONObject){
            JSONObject o=(JSONObject)value;
            for(String key:new String[]{"masterUrl","master_url","urlDefault","urlPre","originUrl","url_list","urlList","UrlList","url","src","displayImage","large","original","infoList"})
                variants(o.opt(key),into,depth+1);
        }
    }
    private void images(JSONArray list) {
        if(list==null)return;
        for(int i=0;i<Math.min(list.length(),MAX_ITEMS);i++){
            Set<URI> choices=new LinkedHashSet<>();
            variants(list.opt(i),choices,0);
            URI best=best(choices);
            if(best!=null && photos.size()<MAX_ITEMS)photos.add(best);
        }
    }
    private URI best(Set<URI> set) {
        URI top=null;
        for(URI value:set)if(top==null || score(value)>score(top))top=value;
        return top;
    }
    private void videoFields(JSONObject obj,String... keys) {
        if(obj!=null)for(String key:keys)variants(obj.opt(key),videos,0);
    }
    private URI playback(URI value){
        // Use the standard public player for this video ID. Never rewrite signed CDN URLs.
        if(source==MediaTask.Source.DOUYIN && "aweme.snssdk.com".equalsIgnoreCase(value.getHost()) &&
            "/aweme/v1/playwm/".equals(value.getRawPath()) &&
            value.getRawQuery().matches("(?:video_id|line|logo_name|ratio)=[A-Za-z0-9_-]+(?:&(?:video_id|line|logo_name|ratio)=[A-Za-z0-9_-]+)*"))
            return URI.create("https://aweme.snssdk.com/aweme/v1/play/?"+value.getRawQuery());
        return value;
    }
    private void post(JSONObject o) {
        JSONObject video=o.optJSONObject("video");
        switch(source){
        case DOUYIN:
            images(o.optJSONArray("images"));
            if(video!=null && videos.isEmpty()){
                durationMs=video.optLong("duration",0);
                JSONArray rates=video.optJSONArray("bit_rate");
                if(rates!=null)for(int i=0;i<Math.min(16,rates.length());i++)
                    videoFields(rates.optJSONObject(i),"play_addr_h264","play_addr");
                videoFields(video,"play_addr_h264","play_addr","playAddr","download_addr");
            }
            break;
        case XHS:
            JSONObject media=video==null?null:video.optJSONObject("media");
            JSONObject stream=media==null?null:media.optJSONObject("stream");
            videoFields(stream,"h264","EF4","EF5","h265","av1");
            if(videos.isEmpty() && video==null){
                images(o.optJSONArray("imageList"));
                images(o.optJSONArray("image_list"));
            }
            break;
        case TIKTOK:
            JSONObject post=o.optJSONObject("imagePost");
            if(post!=null)images(post.optJSONArray("images"));
            videoFields(video,"playAddr","playAddrH264","PlayAddr");
            break;
        case KUAISHOU:
            videoFields(o,"mainMvUrls","photoH264Url","photoUrl","playUrl","videoUrl","photoH265Url");
            break;
        case WEIBO:
            images(o.optJSONArray("pics"));
            JSONObject info=o.optJSONObject("page_info");
            if(info!=null)videoFields(info.optJSONObject("media_info"),"stream_url_hd","stream_url","mp4_hd_url");
            break;
        case TOUTIAO:
            images(o.optJSONArray("image_list"));
            videoFields(o,"video_url","playUrl");
            break;
        case BILIBILI:
            JSONArray urls=o.optJSONArray("durl");
            if(urls!=null && urls.length()==1)variants(urls,videos,0);
            break;
        default:break;
        }
    }
    private void walk(Object node,int depth) {
        if(id.isEmpty() || depth>30 || ++visited>60000)return;
        if(node instanceof JSONObject){
            JSONObject o=(JSONObject)node;
            for(String k:new String[]{"aweme_id","awemeId","noteId","note_id","photoId","photo_id","group_id","item_id","id","idstr","mblogid","bvid"}){
                if(id.equals(o.optString(k,""))){post(o);return;}
            }
            Iterator<String> it=o.keys();
            while(it.hasNext() && visited<60000)walk(o.opt(it.next()),depth+1);
        }else if(node instanceof JSONArray){
            JSONArray a=(JSONArray)node;
            for(int i=0;i<a.length() && visited<60000;i++)walk(a.opt(i),depth+1);
        }
    }
    // Reject deeply nested input before the platform JSON parser recurses.
    private static boolean bounded(String raw){
        int depth=0;
        char quote=0;
        for(int i=0;i<raw.length();i++){
            char c=raw.charAt(i);
            if(quote!=0){
                if(c=='\\')i++;
                else if(c==quote)quote=0;
            }else if(c=='"' || c=='\'')quote=c;
            else if(c=='{' || c=='['){if(++depth>48)return false;}
            else if(c=='}' || c==']'){if(--depth<0)return false;}
        }
        return quote==0 && depth==0;
    }
    private void script(String data,boolean playback) {
        if(data.length()>3_000_000 || data.isEmpty())return;
        try{
            if(data.startsWith("%7B") || data.startsWith("%7b"))data=URLDecoder.decode(data,"UTF-8");
            int a=data.indexOf('{'),b=data.lastIndexOf('}');
            if(a<0 || b<a)return;
            if(a>0 && !data.substring(0,a).trim().matches("(?:window\\.)?(?:__INITIAL_STATE__|__playinfo__|_ROUTER_DATA|__NEXT_DATA__|__APOLLO_STATE__)\\s*="))return;
            String raw=data.substring(a,b+1);
            if(!bounded(raw))return;
            JSONObject tree=new JSONObject(raw);
            if(playback && source==MediaTask.Source.BILIBILI && !id.isEmpty() && tree.optJSONObject("data")!=null)
                post(tree.optJSONObject("data"));
            else walk(tree,0);
        }catch(Exception ignored){ /* Other page metadata can still identify a source. */ }
    }
    List<Item> parse(String html){
        Document doc=Jsoup.parse(html,base.toString());
        if(source==MediaTask.Source.COMMONS){
            Element original=doc.selectFirst(".fullImageLink a[href]");
            if(original!=null)add(photos,original.attr("href"));
        }else{
            for(Element e:doc.select("script:not([src])")){
                String data=e.data().trim();
                script(data,data.startsWith("window.__playinfo__"));
            }
            if(photos.isEmpty() && videos.isEmpty() && !id.isEmpty()){
                for(Element e:doc.select("meta[property=og:video],meta[property=og:video:url],meta[property=og:video:secure_url],meta[name=twitter:player:stream]"))
                    add(videos,e.attr("content"));
                if(videos.isEmpty() && doc.selectFirst("meta[property=og:type][content=image],meta[property=og:type][content=photo]")!=null)
                    for(Element e:doc.select("meta[property=og:image]"))add(photos,e.attr("content"));
            }
        }
        List<Item> result=new ArrayList<>();
        if(!photos.isEmpty()){
            for(URI u:photos)result.add(new Item(u,false));
        }else if(!videos.isEmpty())result.add(new Item(playback(best(videos)),true,durationMs));
        return result;
    }
}
