package one.matrixai.mobile;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;

public class MediaTest {
    private static final String PHONE="00112233445566778899aabbccddeeff";
    private static final long NOW=1800000000L;
    private static final String SHARE="https://www.douyin.com/video/123";
    private static void check(boolean b){if(!b)throw new AssertionError();}
    private static String encode(byte[] bytes){
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
    private static String sign(KeyPair kp,String url) throws Exception {
        byte[] payload=("save-media-v1\n"+PHONE+"\n"+NOW+"\n"+PHONE+"\n"+url).getBytes(StandardCharsets.UTF_8);
        Signature sig=Signature.getInstance("SHA256withECDSA");
        sig.initSign(kp.getPrivate());
        sig.update(payload);
        return "MEDIA1."+encode(payload)+"."+encode(sig.sign());
    }
    private static void deny(String code,byte[] key,String phone,long now) {
        try{MediaTask.verify(code,key,phone,now);throw new AssertionError("accepted invalid invitation");}
        catch(IllegalArgumentException|GeneralSecurityException expected){}
    }
    private static List<MediaPage.Item> parse(String url,String html){
        URI uri=URI.create(url);
        return new MediaPage(MediaTask.Source.from(uri),uri).parse(html);
    }
    private static void one(String page,String html,String expected,boolean video){
        List<MediaPage.Item> result=parse(page,html);
        check(result.size()==1 && result.get(0).url.toString().equals(expected) && result.get(0).video==video);
    }
    public static void main(String[] args)throws Exception {
        check(MediaTask.fileLimit(true)==500_000_000L && MediaTask.fileLimit(false)==24_000_000L);
        check(259_623_453L+4_000_000L<MediaTask.fileLimit(true));
        KeyPairGenerator gen=KeyPairGenerator.getInstance("EC");
        gen.initialize(256);
        KeyPair owner=gen.generateKeyPair();
        byte[] pub=owner.getPublic().getEncoded();
        String good=sign(owner,SHARE);
        check(LocalShare.inspect(good).equals("invitation"));
        check(LocalShare.parse(good)==null);
        check(LocalShare.parse("复制链接 "+SHARE+"。打开应用").toString().equals(SHARE));
        String shortLink="https://v.douyin.com/A-bC_123/";
        check(LocalShare.parse("2.31 复制打开抖音，看看【作品】# 风景\n"+shortLink+" 12/23 E@w").toString().equals(shortLink));
        check(LocalShare.inspect("https://xhslink.com/a/b?x=1&z=2").equals("xhslink.com"));
        check(LocalShare.inspect("https://xhslink.com.evil.example/a").isEmpty());
        check(LocalShare.inspect("https://example.org/ "+SHARE).equals("multiple"));
        check(LocalShare.inspect("https://localhost:443/").isEmpty());
        MediaTask task=MediaTask.verify(good,pub,PHONE,NOW);
        check(task.share.toString().equals(SHARE));
        Map<String,Long> receipts=new HashMap<>();
        check(task.consume(receipts,NOW) && !task.consume(receipts,NOW+1));
        check(!task.consume(receipts,NOW+1800));
        deny(SHARE,pub,PHONE,NOW);
        deny(sign(gen.generateKeyPair(),SHARE),pub,PHONE,NOW);
        deny(good,pub,PHONE.replace('0','1'),NOW);
        deny(good,pub,PHONE,NOW-600);
        deny(good,pub,PHONE,NOW+1800);
        String changed=sign(owner,SHARE+"1");
        deny(changed.substring(0,changed.lastIndexOf('.'))+good.substring(good.lastIndexOf('.')),pub,PHONE,NOW);
        for(String bad:new String[]{"file:///sdcard/a","http://www.douyin.com/video/123","https://127.0.0.1/",
            "https://douyin.com.example.org/","https://douyin.com@evil.example/","https://www.douyin.com:444/",
            "https://unknown.example/","https://www.douyin.com/a\nb","https://upload.wikimedia.org/a"}){
            deny(sign(owner,bad),pub,PHONE,NOW);
        }
        check(!task.source.accepts(URI.create("https://www.xiaohongshu.com/"),true));
        check(!task.source.accepts(URI.create("https://localhost/"),true));
        check(task.source.accepts(URI.create("https://v.douyinvod.com/file"),true));
        URI edgeVideo=URI.create("https://v5-dy-ov-experiment.zjcdn.com/video/tos/cn/file");
        check(task.source.accepts(edgeVideo,true) && !task.source.accepts(edgeVideo,false));
        check(!task.source.accepts(URI.create("https://unrelated.zjcdn.com/file"),true));
        String mobile="https://www.iesdouyin.com/share/video/123/";
        check(task.source.page(URI.create(SHARE+"?share=abc")).toString().equals(mobile));
        check(task.source.page(URI.create(shortLink)).toString().equals(shortLink));
        String player="https://aweme.snssdk.com/aweme/v1/playwm/?line=0&logo_name=video_share&ratio=720p&video_id=abcdefgh";
        check(!task.source.accepts(URI.create(player),false));
        check(!task.source.accepts(URI.create(player.replace("playwm/","other/")),true));
        String routed="<script>window._ROUTER_DATA = {\"loaderData\":{\"video_(id)/page\":{\"videoInfoRes\":{\"item_list\":[{\"aweme_id\":\"123\",\"video\":{\"duration\":11367,\"play_addr\":{\"url_list\":[\""+player+"\"]}}}]}}}}</script>";
        one(mobile,routed,player.replace("/playwm/","/play/"),true);
        one(mobile,routed.replace(player,player+"&sig=abc"),player+"&sig=abc",true);
        MediaPage.Item work=parse(mobile,routed).get(0);
        check(work.matchesDuration(11366) && !work.matchesDuration(2000));
        check(parse(mobile.replace("123","456"),routed).isEmpty());
        check(parse(mobile,"<img class='poster' src='https://p1.douyinpic.com/cover.jpg'>").isEmpty());
        URI from=URI.create("https://v3.douyinvod.com/abc/video/tos/cn/movie");
        URI edge=URI.create("https://cdn.ctydoh.cn/v3.douyinvod.com/abc/video/tos/cn/movie");
        check(!task.source.accepts(edge,true) && task.source.deliveryEdge(from,edge));
        check(!task.source.deliveryEdge(from,edge.resolve("other")));
        check(!task.source.deliveryEdge(from,URI.create(edge.toString().replace("ctydoh.cn","example.net"))));
        check(!task.source.deliveryEdge(from,URI.create(edge.toString().replace("https:","http:"))));
        check(!task.source.deliveryEdge(URI.create(SHARE),edge));
        String photoPage="<script>{\"aweme_id\":\"123\",\"images\":[{\"url_list\":[\"https://p1.douyinpic.com/a\",\"https://p2.douyinpic.com/a\"]},{\"url_list\":[\"https://p1.douyinpic.com/b\"]}]}</script>";
        List<MediaPage.Item> slides=parse(mobile.replace("video","note"),photoPage);
        check(slides.size()==2 && slides.get(0).url.getPath().equals("/a") && slides.get(1).url.getPath().equals("/b"));
        String mp4="https://v.douyinvod.com/a.mp4";
        one(SHARE,"<script>window._ROUTER_DATA = {\"items\":[{\"aweme_id\":\"999\",\"video\":{\"play_addr\":\"https://v.douyinvod.com/other.mp4\"}},{\"aweme_id\":\"123\",\"video\":{\"play_addr\":{\"url_list\":[\""+mp4+"?watermark=1\",\""+mp4+"\"]}}}]}</script>",mp4,true);
        String xhs="https://www.xiaohongshu.com/explore/abc";
        String gallery="<script>window.__INITIAL_STATE__={\"note\":{\"noteId\":\"abc\",\"imageList\":[{\"urlDefault\":\"https://img.xhscdn.com/a.jpg\"},{\"urlDefault\":\"https://img.xhscdn.com/b.jpg\"}]}}</script>";
        List<MediaPage.Item> images=parse(xhs,gallery);
        check(images.size()==2 && !images.get(0).video && images.get(1).url.getPath().equals("/b.jpg"));
        check(parse(xhs+"d",gallery).isEmpty());
        one(xhs,"<script>{\"noteId\":\"abc\",\"video\":{\"media\":{\"stream\":{\"EF4\":[{\"masterUrl\":\"https://v.xhscdn.com/1\"}]}}}}</script>","https://v.xhscdn.com/1",true);
        one("https://www.kuaishou.com/short-video/112","<script>{\"photoId\":\"112\",\"mainMvUrls\":[{\"url\":\"https://v.yximgs.com/file\"}]}</script>","https://v.yximgs.com/file",true);
        one("https://www.tiktok.com/@user/video/123","<script>{\"id\":\"123\",\"video\":{\"playAddr\":\"https://v.tiktokcdn.com/a\"}}</script>","https://v.tiktokcdn.com/a",true);
        one("https://m.weibo.cn/status/abc","<script>{\"mblogid\":\"abc\",\"pics\":[{\"large\":{\"url\":\"https://i.sinaimg.cn/a\"}}]}</script>","https://i.sinaimg.cn/a",false);
        one("https://www.toutiao.com/article/123","<script>{\"group_id\":\"123\",\"image_list\":[{\"url\":\"https://i.toutiaoimg.com/1\"}]}</script>","https://i.toutiaoimg.com/1",false);
        one("https://www.bilibili.com/video/BV123","<script>window.__playinfo__={\"data\":{\"durl\":[{\"url\":\"https://i.bilivideo.com/1.mp4\"}]}}</script>","https://i.bilivideo.com/1.mp4",true);
        one("https://commons.wikimedia.org/wiki/File:Example.jpg","<div class=fullImageLink><a href='https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg'></a></div>","https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg",false);
        check(parse(SHARE,"<meta property='og:image' content='https://i.douyinpic.com/cover.jpg'>").isEmpty());
        check(parse(SHARE,"<meta property='og:video' content='https://localhost/file'>").isEmpty());
        System.out.println("Signed invitations, target, expiry, replay, URL restrictions and eight public page formats passed");
    }
}
