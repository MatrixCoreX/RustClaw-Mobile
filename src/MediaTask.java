package one.matrixai.mobile;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;

/** A single device-bound permission to save one shared post. Never interpret commands. */
final class MediaTask {
    static final long TTL = 1800;
    static final int TASK_MB=500, IMAGE_MB=24;
    static final long MB=1_000_000L;
    static long fileLimit(boolean video){
        return (video?TASK_MB:IMAGE_MB)*MB;
    }
    final String nonce;
    final long issued;
    final URI share;
    final Source source;

    enum Source {
        DOUYIN("douyin.com iesdouyin.com","douyinvod.com douyinpic.com byteimg.com bytecdn.cn pstatp.com"),
        XHS("xiaohongshu.com xhslink.com xhslink.cn","xhscdn.com"),
        KUAISHOU("kuaishou.com gifshow.com","kwai.net kwaicdn.com yximgs.com ksyungslb.com"),
        TIKTOK("tiktok.com","tiktokcdn.com tiktokcdn-us.com tiktokv.com"),
        WEIBO("weibo.com weibo.cn","sinaimg.cn weibocdn.com"),
        TOUTIAO("toutiao.com","toutiaoimg.com toutiaovod.com byteimg.com pstatp.com"),
        BILIBILI("bilibili.com b23.tv","bilivideo.com hdslb.com"),
        COMMONS("commons.wikimedia.org","upload.wikimedia.org"),
        MDN("interactive-examples.mdn.mozilla.net","");

        final String[] pages, cdns;
        Source(String pages,String cdns) {
            this.pages=pages.split(" ");
            this.cdns=cdns.split(" ");
        }
        static boolean listed(String host,String[] domains) {
            for(String suffix:domains) {
                if(!suffix.isEmpty() && (host.equals(suffix) || host.endsWith("."+suffix)))return true;
            }
            return false;
        }
        URI page(URI uri) {
            if(this==DOUYIN && accepts(uri,false) &&
                ("www.douyin.com".equalsIgnoreCase(uri.getHost()) || "douyin.com".equalsIgnoreCase(uri.getHost())) &&
                uri.getRawPath().matches("/(?:video|note)/[0-9]{1,24}/?")){
                return URI.create("https://www.iesdouyin.com/share"+uri.getRawPath().replaceFirst("/$","")+"/");
            }
            return uri;
        }
        private static boolean secure(URI uri){
            String host=uri.getHost();
            return host!=null && "https".equalsIgnoreCase(uri.getScheme()) && uri.getPort()==-1 &&
                uri.getRawUserInfo()==null && uri.getRawFragment()==null && uri.toString().length()<=8192 &&
                host.equalsIgnoreCase(uri.getRawAuthority());
        }
        private static boolean videoHost(String host){
            return host.endsWith(".douyinvod.com") || host.matches("v[0-9]+-dy-ov-experiment\\.zjcdn\\.com");
        }
        // A delivery edge is valid only as a redirect of the same video from the platform's CDN.
        boolean deliveryEdge(URI from,URI next){
            if(this!=DOUYIN || !secure(from) || !secure(next) ||
                !videoHost(from.getHost().toLowerCase(Locale.ROOT)))return false;
            String path=from.getRawPath();
            int start=path.indexOf("/video/tos/");
            return start>=0 && next.getRawPath().endsWith(path.substring(start)) &&
                listed(next.getHost().toLowerCase(Locale.ROOT),new String[]{"ctydoh.cn","hbttl.cn","bdcgslb.com"});
        }
        boolean accepts(URI uri,boolean media) {
            if(!secure(uri))return false;
            String host=uri.getHost().toLowerCase(Locale.ROOT);
            if(this==DOUYIN && media && videoHost(host))return true;
            if(this==DOUYIN && host.equals("aweme.snssdk.com"))
                return media && uri.getRawPath().matches("/aweme/v1/play(?:wm)?/") &&
                    uri.getRawQuery()!=null && uri.getRawQuery().matches("(?:[^&]+&)*video_id=[A-Za-z0-9_-]{8,128}(?:&[^&]+)*");
            if(this==MDN)return host.equals(pages[0]) && uri.getRawPath().matches("/media/cc0-(images|videos)/[a-zA-Z0-9_.-]+");
            if(this==COMMONS)return media ? host.equals(cdns[0]) && uri.getRawPath().startsWith("/wikipedia/commons/")
                : host.equals(pages[0]) && uri.getPath().startsWith("/wiki/File:");
            return listed(host,pages) || (media && listed(host,cdns));
        }
        static Source from(URI uri) {
            for(Source s:values())if(s.accepts(uri,false))return s;
            throw new IllegalArgumentException();
        }
    }

    private MediaTask(String[] fields) {
        issued=Long.parseLong(fields[2]);
        nonce=fields[3];
        share=URI.create(fields[4]);
        source=Source.from(share);
    }
    private static byte[] decode(String s) {
        byte[] bytes=Base64.getUrlDecoder().decode(s);
        if(!Base64.getUrlEncoder().withoutPadding().encodeToString(bytes).equals(s))throw new IllegalArgumentException();
        return bytes;
    }
    static MediaTask verify(String input,byte[] key,String device,long now) throws GeneralSecurityException {
        if(input==null || input.length()>6400)throw new IllegalArgumentException();
        String[] token=input.trim().split("\\.",-1);
        if(token.length!=3 || !"MEDIA1".equals(token[0]))throw new IllegalArgumentException();
        byte[] payload=decode(token[1]);
        Signature verifier=Signature.getInstance("SHA256withECDSA");
        verifier.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(key)));
        verifier.update(payload);
        if(!verifier.verify(decode(token[2])))throw new SignatureException();
        String[] fields=new String(payload,StandardCharsets.UTF_8).split("\n",-1);
        if(fields.length!=5 || !"save-media-v1".equals(fields[0]) ||
            !fields[1].matches("[a-f0-9]{32}") || !fields[1].equals(device) ||
            !fields[2].matches("[0-9]{10}") || !fields[3].matches("[a-f0-9]{32}"))throw new IllegalArgumentException();
        MediaTask task=new MediaTask(fields);
        if(!task.validAt(now))throw new IllegalArgumentException();
        return task;
    }
    boolean validAt(long now) {return issued<=now+30 && now<issued+TTL;}

    // Call under the same lock as the durable commit. Only expired nonces can be removed.
    boolean consume(Map<String,Long> used,long now) {
        used.values().removeIf(expiry -> expiry<=now);
        if(!validAt(now) || used.containsKey(nonce) || used.size()>=128)return false;
        used.put(nonce,issued+TTL);
        return true;
    }
}
