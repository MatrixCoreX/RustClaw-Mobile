#!/usr/bin/env python3
"""Local owner console. Sign one media share. No network access or private key export."""
import argparse
import base64
from pathlib import Path
import re
import secrets
import stat
import time
from urllib.parse import urlsplit
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

HOME = Path.home() / '.config' / 'mobile-agent'
PUBLIC = Path(__file__).resolve().parents[1] / 'configs' / 'media_owner.pub'
SITES = ('douyin.com','iesdouyin.com','xiaohongshu.com','xhslink.com','xhslink.cn',
         'kuaishou.com','gifshow.com','tiktok.com','weibo.com','weibo.cn','toutiao.com',
         'bilibili.com','b23.tv','commons.wikimedia.org','interactive-examples.mdn.mozilla.net')

def encode(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b'=').decode('ascii')

def issue(target, share):
    target = target.strip().lower()
    if not re.fullmatch('[0-9a-f]{32}', target):
        raise ValueError('请复制手机「设置 → 管理员媒体任务」中的 32 位接收码。')
    urls = re.findall(r'https://[^\s<>"，。！？、【】《》“”]+', share)
    if len(urls) != 1:
        raise ValueError('每次请提供一条含 HTTPS 链接的分享文案。')
    url = urls[0].rstrip(").,;!?】］」』）'").split('#',1)[0]
    parsed = urlsplit(url)
    if not (parsed.hostname and parsed.netloc.lower() == parsed.hostname
            and any(parsed.hostname == site or parsed.hostname.endswith('.'+site) for site in SITES)
            and len(url.encode()) <= 4096 and '\\' not in url):
        raise ValueError('暂不支持这个来源，请检查分享链接。')
    keyfile = HOME / 'media-owner.pem'
    if not keyfile.is_file() or keyfile.is_symlink() or stat.S_IMODE(keyfile.stat().st_mode) & 0o077:
        raise ValueError('找不到管理员密钥，或密钥文件权限过宽。')
    key = serialization.load_pem_private_key(keyfile.read_bytes(), password=None)
    public = key.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)
    if public != base64.b64decode(PUBLIC.read_bytes()):
        raise ValueError('管理员密钥与安装包不匹配。')
    payload = '\n'.join(('save-media-v1', target, str(int(time.time())), secrets.token_hex(16), url)).encode()
    signature = key.sign(payload, ec.ECDSA(hashes.SHA256()))
    return 'MEDIA1.' + encode(payload) + '.' + encode(signature)

def console():
    import tkinter as tk
    from tkinter import ttk
    root = tk.Tk()
    root.title('签发媒体下载任务')
    root.columnconfigure(0, weight=1)
    frame = ttk.Frame(root, padding=22)
    frame.grid(sticky='ew')
    frame.columnconfigure(0, weight=1)
    ttk.Label(frame, text='接收手机',font=('',13,'bold')).grid(sticky='w')
    phone = ttk.Entry(frame,width=54)
    phone.grid(sticky='ew', pady=(6,16))
    target = HOME/'media-target'
    if target.exists():
        phone.insert(0,target.read_text().strip())
    ttk.Label(frame,text='公开作品的分享文案或链接',font=('',13,'bold')).grid(sticky='w')
    share = tk.Text(frame,height=5,width=55,wrap='word')
    share.grid(sticky='ew',pady=(6,12))
    status = tk.StringVar(value='请仅下载自己发布或获准保存的内容。')
    def sign():
        try:
            code = issue(phone.get(),share.get('1.0','end'))
        except (OSError,ValueError) as e:
            status.set(str(e))
            return
        root.clipboard_clear()
        root.clipboard_append(code)
        status.set('已复制任务码。请发给目标手机，30 分钟内分享给应用。')
    ttk.Button(frame,text='签发并复制一次性任务码',command=sign).grid(sticky='ew',ipady=5)
    ttk.Label(frame,textvariable=status,wraplength=455).grid(sticky='w',pady=(12,0))
    share.focus()
    root.mainloop()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--device', help='32-character receiving ID')
    parser.add_argument('share',nargs='?')
    args = parser.parse_args()
    if args.share is None and args.device is None:
        console()
    elif not args.share or not args.device:
        parser.error('specify --device and one share')
    else:
        try:
            print(issue(args.device,args.share))
        except (OSError,ValueError) as e:
            parser.error(str(e))
