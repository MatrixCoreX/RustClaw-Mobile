package one.matrixai.mobile;

import java.net.URI;

/** Only canonical public post IDs cross the wire. The phone chooses the HTTPS origin and path. */
final class PublicPost {
    static final String CAPABILITY="android.media.save";
    private static final String PREFIX="{\"capability\":\""+CAPABILITY+"\",\"args\":{\"post\":\"";
    private static final String SUFFIX="\"}}";

    static String read(String payload){
        WorkProtocol.require(payload.length()<=160 && payload.startsWith(PREFIX) && payload.endsWith(SUFFIX));
        String post=payload.substring(PREFIX.length(),payload.length()-SUFFIX.length());
        url(post);
        return post;
    }
    static URI url(String post){
        String[] p=post.split(":");
        if(post.matches("douyin-(video|note):[0-9]{1,24}"))return URI.create("https://www.douyin.com/"+p[0].substring(7)+"/"+p[1]);
        if(post.matches("xhs:[a-f0-9]{24}"))return URI.create("https://www.xiaohongshu.com/explore/"+p[1]);
        if(post.matches("bilibili:BV[A-Za-z0-9]{10}"))return URI.create("https://www.bilibili.com/video/"+p[1]);
        if(post.matches("kuaishou:[A-Za-z0-9_-]{6,40}"))return URI.create("https://www.kuaishou.com/short-video/"+p[1]);
        if(post.matches("weibo:[0-9]{1,20}:[A-Za-z0-9]{5,24}"))return URI.create("https://weibo.com/"+p[1]+"/"+p[2]);
        if(post.matches("toutiao:[0-9]{1,24}"))return URI.create("https://www.toutiao.com/video/"+p[1]+"/");
        if(post.matches("tiktok:[A-Za-z0-9_.]{1,24}:[0-9]{1,24}"))return URI.create("https://www.tiktok.com/@"+p[1]+"/video/"+p[2]);
        throw new SecurityException();
    }
}
