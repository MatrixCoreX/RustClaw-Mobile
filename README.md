# Android mobile agent

[下载正式版 APK · Android release](https://github.com/MatrixCoreX/RustClaw-Mobile/releases/latest) · [安装说明 · Installation](INSTALL.md)

Standalone Android app for direct model conversations, NNI assets, simulated heartbeat participation and Bancor. Android 9 or later and a current Android System WebView are required. The display name comes from `configs/product_identity.toml`.

### C2C 交易 · C2C Trading

从「资产 → C2C 交易」在同一列表查看出售和求购。橙色表示出售，蓝色表示求购。地区菜单可以选「当前地区」或「查看全部地区」，也可以按国家、省州、城市和区县搜索。地名联想在手机上完成，没找到时可以手填。可公开的联系方式为微信、Telegram 或电话。出售和求购仅支持账户 USD，线下可选择美元（USD）或人民币（CNY）结算。发布需使用持有私钥的已绑定本机账户。观察钱包只能浏览。出售数量最多为账户 USD 余额减去已在售的 USD 数量，求购不检查资产余额。地区、联系方式、报价和公钥会公开 3 天（72 小时），可在「我的发布」提前下架。请私下约定公共场所见面，不要预付。平台不冻结或代收资金，卖家当面核实全款和买家公钥后自行确认转账。

In **Assets → C2C Trading**, sales (orange) and requests (blue) share a single feed. Choose Current area or All areas, or search by country or region, state, city and district. Place suggestions work offline. You can also type a location manually. Choose WeChat, Telegram or phone for public contact. Only account USD can be sold or requested. Choose US dollars or Chinese yuan for in-person payment. Only the linked local wallet holding the signing key can post. Watch-only wallets can browse. A sell post cannot exceed the asset balance minus other active sell offers for that asset. Buy requests do not require an asset balance. Your contact, area, price, quantity and public key are public for 3 days (72 hours) or until removed under **My posts**. Arrange a public meeting privately. Never prepay. There is no escrow. The seller checks full payment and the buyer’s key in person before manually confirming a transfer.

筛选时点击「当前地区」可按定位城市查看订单。发布时点击「使用当前位置」可填写表单。两者都只使用一次大致位置。系统定位和地名解析服务会尝试填写国家、省州和城市。使用 10 分钟内的最近位置时，页面会提示核对。区县可手动填写。核对后再筛选或发布。定位失败或拒绝授权时可以手动填写。应用不申请精确或后台定位，交易服务器只接收选择的地区文字。

Tap **Current area** to filter by your city or **Use current location** to fill the listing editor. Each requests an approximate location once. Android’s location and geocoding services suggest the country, state and city. The picker indicates if it uses a recent fix up to ten minutes old. Check the values and optionally enter a district before applying a filter or posting. Manual entry works without permission. The app requests no precise or background location. Only the region fields go to the marketplace.

### App updates

The release build checks the repository in `configs/product_identity.toml` on startup and foreground return. If the GitHub check fails, the app checks the official website configured in the same file. Automatic checks wait 24 hours after success or one hour after failure. Settings offers a manual check. Publish a stable `vX.Y.Z` tag with both `<release_product>-X.Y.Z.apk` and `SHA256SUMS`. Keep the configured release product stable when changing the display name. The APK asset must include a sha256 digest. New releases download to private cache on unmetered Wi-Fi by default. Only an explicit tap opens the Android installer after digest, version, package and signer verification. See [Installation](INSTALL.md) for verification and upgrade steps.

**屏幕常亮和奖励心跳都无需 USB 调试。** 熄屏后心跳仍可运行。选择「永不」无需开发者选项，只有充电时的「保持唤醒」需要。详见[常亮设置](INSTALL.md#保持屏幕常亮可选)。

**USB debugging can stay off for both screen settings and reward heartbeats.** Heartbeats can run with the screen off. Only the charging option requires Developer options. See [Keep screen on](INSTALL.md#keep-screen-on-optional).

### Device checks and on-device AI

In **Settings → Device checks**, run nine fixed diagnostics. Page interaction, screenshots and layout checks use a bundled test page. Network tests use the built-in nodes. Throughput, media extraction and short playback use a public sample with a pinned digest. The AI check uses generated text and silence. Choose personal files separately in **On-device AI** for local OCR, classification or English and Chinese WAV transcription. See [model notices](THIRD_PARTY.md).

Heartbeat enrollment is off on first install. It never claims checks. **Claim and run one check** requires a bound device, a supported built-in node and an Android-capable work service. The app uses the desktop HTTPS work challenge and signed control envelopes. Each tap requests at most one device-specific check, with up to 25 seconds of idle waiting. The app rejects commands, custom parameters and arbitrary targets. Only status and numeric metrics are reported. The last 30 checks are available on the phone. Screenshots are transient.

首次安装默认关闭心跳。进入「设置 → 设备巡检」可独立运行九项固定测试。网页检查使用内置页面，网络检查访问内置节点，测速、播放和媒体检查使用固定视频样本。管理员巡检需要手机已绑定、服务端支持安卓巡检，并由机主点击「领取并运行一次」。每次最多领取一项，空闲等待上限为 25 秒。仅回传状态和数字指标，本机保留最近 30 条记录。截图仅供当次预览。在「本地 AI」选择的图片和语音仅在本机处理。

### Download in Chat

Paste a supported public post or its copied share message into Chat. When the button changes to **Save**, tap it to download on this phone. The link and the receipt stay in local chat history and are excluded from model requests. This action cannot target another phone. Only the separate signed invitation path supports cross-device delivery.

### Receive media

An authorized admin download runs alongside chat. Tap the header status for progress, stop controls and records in Settings. Leaving the app cancels the admin transfer. On Android 10 or newer, these files go to `Download/AdminMedia/`. Android 9 uses the same folder within app-specific storage. Personal downloads keep their usual gallery destinations.

Paste a full share message or one public link into chat. When the button reads **Save**, tap it to download on this phone. Douyin short links and desktop video or photo links use the public mobile post, with the post ID checked before reading the media. When the post supplies a video duration, the phone checks it against the downloaded MP4 before publishing.

Use **Settings → Admin invites → Copy ID** to give the owner this installation’s receiving ID. The owner runs `python3 tools/media_owner.py` on the signing computer (Python, Tk and cryptography), enters that ID and a single authorized public share, then sends the copied invitation through a channel of their choice. It contains the link in readable form. Share the invitation as plain text to the app or use **Import invitation**. The recipient can opt in once, decline, stop a transfer or revoke future use at any time. With access enabled, a valid signed invitation starts on import or sharing without a second prompt. Download activity lists the last 50 attempts on the phone. Media task earnings are planned but not active. No remote listener, heartbeat enrollment, USB debugging, model or server-side parser is involved.

The signing computer keeps a separate P-256 key at `~/.config/mobile-agent/media-owner.pem` with owner-only permissions. Only the matching public key from `configs/media_owner.pub` ships in the app. Protect the private file. Anyone who can use it can issue invitations. Replacing the trusted signer requires an app update. Each signed post is bound to one installation, expires in 30 minutes and is consumed on acceptance, even if the download fails. Retry by issuing a new invitation. Never send a private key.

The phone reads supported public page data for Douyin, Xiaohongshu, Kuaishou, TikTok, Weibo, Toutiao and Bilibili. Public Commons image pages and MDN CC0 sample files are also supported. Only exposed JPEG, PNG, WebP or MP4 sources are eligible. Some pages need a login, JavaScript, split streams or protected playback and will not work. There is no watermark removal or watermark-free guarantee. Each request is limited to 32 files, 500 MB total, 24 MB per image and five minutes. Android 10+ writes personal downloads to Pictures/Media or Movies/Media. Android 9 saves to app-specific external storage. No media or history is uploaded to the owner.

**Settings → Language** defaults to **System**. If the phone’s first language is Chinese, the app and heartbeat notifications use Chinese. All other languages use English. Choose **中文** or **English** to keep a fixed language. Select **System** to follow the phone again. Chat messages stay as written.

New installations start in **Dark** mode with the **Default** palette. In **Settings → Appearance**, you can switch to **Classic green** and choose **Light**, **Dark** or **System**. The app remembers both choices.

Copy your asset address as `PUB_K1_`. Both prefixed and bare asset keys work for viewing accounts and sending funds. **Assets → Rewards** shows and copies the simulated chip public key in NNI Base58 by default, just like the desktop app. You can switch to raw hex. It identifies the phone and cannot receive funds. Viewing it never enrolls a device. Green tiles indicate a recent eligible heartbeat, blue indicates waiting, retrying or ineligibility, and a static gray board indicates a stopped service. Only settled rewards appear as credits.

In **Settings → LLM allowance** or **Model settings**, tap **Set up LLM in one tap**. The phone creates or reuses a local signing identity. Only a public key, a setup flag and proof of possession go to the fixed relay during enrollment. No heartbeat, chat, phone brand, account or administrator approval is needed. New devices require an available self-service slot on the server. The per-device credential stays in encrypted app storage. Admins can inspect usage and block or unblock a public key. A blocked credential cannot be reused. The allowance view shows remaining calls and the next reset without using a call.

For a personal key the normal APK sends chat messages to the configured OpenAI-compatible HTTPS endpoint. Configure the base URL, model ID and your own API key. No model key ships with the app. Conversation history is local. NNI requests use a separate client with no access to the chat authorization header.

Bancor shows AIC and USD market reserves separately from the USD funding balance. Both are read-only. Only your own available balance can be traded.

Use **Assets → Switch account → Import private key** to add a local K1 wallet. An import selects the new wallet and keeps existing wallets. **Bancor → Switch wallet** clears the previous amount and quote. Only local wallets are available for trading. Switching wallets leaves the reward account unchanged.

Use **Assets → Rewards → Relink chip** to choose another local wallet. Verify the current and target public keys, then confirm your screen lock. Only the reward link changes after the server confirms the operation. Existing balances stay in their original wallets. If verification is interrupted, select the same target and retry.

Back up each key in **Assets → Account & backup**. Long-press to select part of a key or use **Copy full private key**. The key hides after 60 seconds. Clipboard cleanup is best effort and may be delayed while the app is in the background. Clipboard history and synced copies can persist. Prefer offline backups.

Back up your private key before uninstalling or clearing app data. Screen-lock confirmation is required to reveal a private key, send funds or execute a trade. Read-only addresses can be inspected independently. Transfers and trades use one-time owner-signed challenges. There is no automatic trade or transfer.

Use **Settings → NNI heartbeat node** to select one of two built-in nodes or check and use one trusted custom HTTPS origin. Test connection checks the selected node without submitting device information. Node 1 is the default. Each heartbeat uses one node for both the request and verification. Changing nodes takes effect on the next cycle without starting, stopping, or resetting the heartbeat. An active custom node receives the device fingerprint and public key. Its network check cannot establish operator trust. Removing it restores Node 1. Enrollment and financial requests only use built-in nodes.

Select **Settings → Reward settings → Enable rewards** to register the simulated device. An app-scoped installation fingerprint, the owner signature and a device signature establish the binding. Subsequent heartbeats require the enrolled key and a fresh process signature. A running foreground service can be stopped from the app or its notification. The OS may suspend or stop it. A signed heartbeat is not remote attestation. Resetting data, replacing the signing certificate or switching Android users may invalidate the binding. Backing up an asset key alone cannot restore an Android Keystore device key.

CI tests the exact commit and builds two APKs. Only the lab variant can reach a loopback test server via USB reverse forwarding. Keep the test app out of production. Before updating a device, sign the verified CI package with the same locally held Android application certificate. Never commit signing material. Run module tests using `npm ci --ignore-scripts` and `npm test`.

## 手机端

在对话框粘贴一条支持的公开作品链接或完整分享文案，点「保存」即可用本机网络下载。无需配置模型。分享文案和下载记录只在本机聊天历史里保留，不发送给模型，不能指定其他设备。

抖音短链、网页版视频和图文链接会解析到公开的手机分享页，核对作品编号，按顺序保存图片。页面提供视频时长时，保存前会核对 MP4 的时长。仅支持页面公开提供的媒体，无法保证无水印。

「设置 → 管理员媒体任务」可以复制本机接收码。管理员在签发电脑运行 `python3 tools/media_owner.py`，填入接收码和一条有权保存的公开作品分享文案，复制任务码发给接收方。请把任务码当作原链接妥善保管。手机通过系统分享接收文本，或点「导入任务码」粘贴。手机自行解析和下载，不回传文件。下载时可以继续聊天或使用其他功能。轻点顶部「下载中」查看执行进度、停止任务或查看记录。离开应用会停止管理员下载。管理员任务统一保存到 `Download/AdminMedia/`，安卓 9 使用应用专属目录下的同名文件夹。

首次使用可选择是否允许管理员任务，授权后分享或导入有效任务码会直接开始下载。用户可在「设置 → 管理员媒体任务」关闭。关闭会影响将来上线的媒体任务收益。「调用记录」保留最近 50 次本机和管理员媒体下载，包含来源网站、时间、状态、文件数量及接收数据量，不包含完整链接或任务码。没有常驻指令通道、代理或流量转发功能。

每次任务最多 32 个文件，总量 500 MB，单张图片 24 MB，限时 5 分钟。任务码绑定一台手机，30 分钟内有效，接收后即用掉，失败或取消后需要重新签发。签发电脑的管理员私钥不可外传。应用只接收固定管理员的签名，普通链接无法执行。仅支持页面公开提供的部分图片和 MP4，无法保证无水印。需要登录、动态加载、音视频分轨或受保护的内容可能无法保存。

在「设置 → LLM 用量」或「模型设置」点「一键配置 LLM」，服务有自动接入名额时，手机会创建或复用本地设备身份，完成签名验证并启用额度。无需开启心跳或等待管理员逐台审批。后台按设备公钥管理用量和拉黑状态。你也可以在「模型设置」使用自己的 API Key。

「设置 → 界面语言」默认跟随系统。手机的首选语言为中文时，界面和心跳通知显示中文，其他语言显示英文。手动选择「中文」或「English」后会记住选择，点「跟随系统」可恢复自动切换。对话原文不变。

首次安装后使用「默认」配色和「深色」模式。在「设置 → 外观」可以切换到「经典绿」配色，明暗模式可选「浅色」「深色」或「跟随系统」。应用会记住这两项选择。

收款请复制 `PUB_K1_` 开头的资产公钥，查看账户和转账也兼容原来的无前缀地址。「资产 → 奖励」默认使用与电脑端一致的 NNI Base58 格式显示和复制模拟芯片公钥，也可切换为原始十六进制。它只用于识别设备，不能收款。查看公钥不会生成新身份。绿色方块表示最近心跳已确认且具备计奖资格，蓝色表示等待、重试或暂未计奖，灰色静止表示已停止。到账以流水为准。

Bancor 走势图下方分别列出市场储备（AIC 和 USD）与资金池余额（USD）。两项仅供查看，买卖时以个人账户的可用余额为准。

在「设置 → NNI 心跳节点」选择内置节点 1（默认）、节点 2，或添加一个可信的自定义 HTTPS 节点。可点「检测连接」检查当前节点，不提交设备信息。切换从下一轮心跳生效，不会重启服务或改变绑定。自定义节点会收到设备公钥与指纹，网络检查不能证明运营方可信。移除正在使用的自定义节点会恢复节点 1。账户绑定、资产和交易只使用内置节点。

在「设置 → 奖励设置」中选择「开启奖励」，或先在资产页导入已有资产账户。「资产 → 奖励」仍显示奖励状态，可点「奖励设置」进入设置页。请设置锁屏密码并离线备份私钥。卸载或清空数据会删除本机的设备密钥，资产私钥备份不能还原设备身份。模拟芯片的奖励权重为真实芯片的 1/100。实际收益以结算流水为准。

点「关闭奖励」可停止后台心跳。系统省电、断网和强制停止可能影响后台心跳。设备指纹用于减少重复领取，无法证明物理设备唯一或程序未经修改。
