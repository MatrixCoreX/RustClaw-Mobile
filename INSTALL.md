# Android 安装说明 · Installation guide

[下载正式版 APK / Download the signed APK](https://github.com/MatrixCoreX/RustClaw-Mobile/releases/latest) · [English](#english)

## 中文

1. 准备 Android 9 或更新的手机，更新 Android 系统 WebView。打开上方发布页，展开 **Assets**，下载后缀为 `.apk` 的文件。源代码压缩包和 CI 测试包不用于日常安装。
2. 在手机的「下载」中点开 APK。如果系统询问安装来源，仅为打开 APK 的浏览器或文件管理器允许本次安装，完成后关闭该权限。日常使用无需 USB 调试或开发者模式。
3. 自动接收媒体任务默认关闭。绑定账户后，可在「设置 → 管理员媒体任务」一次开启。此后应用在前台时会连续接收发给本机的公开作品任务，使用本机网络和存储，来源网站可以看到出口 IP。在同一设置中可停止当前任务、查看记录或关闭自动接收。离开应用会停止当前任务。
4. 在「设置 → LLM 用量」或「模型设置」点「一键配置 LLM」。支持自动接入且有名额时，手机通过设备签名自动领取并启用额度，无需管理员逐台审批。管理员可查看公钥和用量，并能停用该公钥的 LLM 权限。也可自行配置服务地址、模型名和 API 密钥。保存公开媒体无需模型。
5. 首次安装后，奖励默认关闭。进入「设置 → 奖励设置 → 开启奖励」，按提示创建账户或绑定已有账户。请离线备份资产私钥，切勿发给他人。在「资产 → 奖励」查看确认状态，实际到账以流水为准。开启后重新打开应用会尝试恢复心跳，点「关闭奖励」可关闭自动恢复。
6. 「设置 → 设备巡检」可单独运行本机测试。只有点「领取并运行一次」才会向支持手机巡检的内置节点请求一次管理员巡检。请保持应用在前台。巡检只回传状态和数字指标，任务收益尚未上线。
7. 在「设置 → 本地 AI」选择图片或音频，文件在手机上处理。语音支持最长 5 分钟的 16 kHz 单声道、16 位 PCM WAV 文件。安装包包含离线模型，建议用 Wi-Fi 下载。

**删除聊天消息**　点消息旁的「⋯」，选择「仅删除这条消息」或「删除这轮问答」。也可用输入框下方的「清空本机对话」。删除无法撤回，只影响本机，已下载的文件会保留。

**打开后黑屏或页面未显示**　OPPO、其他 ColorOS 机型和旧版 Android 可直接覆盖安装。若启动页提示无法显示，请点「用兼容显示模式重试」。仍无法打开时，请先在系统更新或手机自带的软件商店更新 Android 系统 WebView 并重启手机。请勿清除应用数据或卸载，以免丢失未备份的钱包。无需打开 USB 调试。

**钱包与奖励账户**　在「资产 → 切换账户 → 导入私钥」输入 K1 私钥。导入后可切回原钱包。在「Bancor → 切换钱包」更换交易钱包时，会清空原金额和报价。切换钱包不改变奖励账户。要更换本机后续奖励的接收账户，请打开「资产 → 奖励 → 芯片换绑」，选择持有私钥的本机钱包，核对两个公钥并通过锁屏验证。原有余额留在原账户。

**备份私钥**　逐个切换到本机钱包，在「账户与备份」验证身份。长按选取文字，或点「复制完整私钥」。窗口将在 60 秒后隐藏。剪贴板可能保留历史记录或同步到其他设备，建议离线手抄。请勿把私钥发给他人或模型。

**在聊天中查询 NNI**　点一下空白输入框，下方才会随机显示三个问题。开始输入或点到别处会收起建议。点一条即可发送，也可以直接问「我挖了多少」「现在产生的总量多少」「100 USD 能换多少 AIC」。可接着问「那昨天呢」。累计奖励以本机签名查询的账本为准。全网已发奖励与总发行量分别展示。指定日期超出本机最近 100 条明细时，会标注并汇总绑定账户的奖励入账，可能包含多台设备。模型通过只读工具选择查询并解读结果，会收到问题和必要的统计数据。私钥、完整公钥与签名不会作为查询结果发送给模型。一次查询通常使用两次模型额度。用完后可点「配置自己的模型」，或等待重置。心跳操作、转账和兑换仍需前往对应页面确认。

**真机验证**　无需另装插件或关闭锁屏。部分手机会由系统联网补充证明密钥。服务要求验证时，官方节点会收到用于核验的硬件证书链和签名，私钥保留在手机中。验证会检查应用签名、版本、系统启动状态和证书有效性。模拟器、修改版、解锁引导程序的设备以及无法提供可信硬件证明的手机可能无法领取额度或奖励。请先更新正式版和系统，仍不通过时可使用自己的模型账号。请勿为此自行重锁引导程序。

**基础检查**　尚未通过严格验证的手机若无法提供硬件证明，正式版可在本机检查安全密钥、触屏等硬件特征，并签名提交检查结果。通过后自动按权重 1 参与奖励。明显的模拟设备、严格验证被拒绝的请求不能通过。已严格验证过的设备和官方模型额度仍按原规则验证。

**验证方式**　在「设置 → 奖励设置 → 本机验证方式」查看当前安装包能够尝试的验证。所有型号优先使用系统硬件证明，支持 StrongBox 的手机在普通证明暂不可用时会自动尝试安全芯片。品牌和型号只供本机显示。验证能否通过取决于系统、硬件、可信证书及服务端当次检查。

**网络受限时**　无需登录 Google 账号或手动选择线路。系统可直接提供受信任的厂商硬件证明时，由官方节点验证。在支持的系统上，遇到临时密钥补充故障时，应用会自动尝试用此前通过验证的本机密钥签署新请求。仅限同一版本、同一用途且服务器记录有效。新安装、升级后首次验证或缺少可信硬件凭据时可能仍需联网更新系统。无需卸载或清除数据。

### 保持屏幕常亮（可选）

**保持亮屏和奖励心跳都无需开启 USB 调试。** 心跳可以在熄屏后继续运行。系统省电或断网可能延迟确认，可在「资产 → 奖励」查看最近确认时间。

在应用的「设置 → 保持屏幕常亮」中选择手机品牌，按需选择一种方式。

- **拔线后也保持亮屏**　无需开启开发者选项。小米手机可在系统「设置 → 锁屏 → 自动锁屏」选择「永不」。其他机型可搜索「休眠」「屏幕超时」或「自动息屏」。如果只能选择时长，请选最长时间，到时仍会熄屏。
- **仅在充电时常亮**　需要开启开发者选项，USB 调试可以保持关闭。小米手机可在「关于手机 → 全部参数与信息」连续点按 OS 版本或 MIUI 版本 7 次，再进入「更多设置 → 开发者选项」，打开「保持唤醒」。接上电源并解锁手机，拔线后恢复原来的自动锁屏设置。

菜单因机型而异，请以对应机型的官方手册为准。请保留锁屏密码，离开时手动锁屏。

**更新**　启动或回到前台时，应用优先检查 GitHub 正式发布页，连接失败或版本信息不完整时自动改查[官网](https://matrixai.one/android/)。成功后 24 小时内不重复自动联网检查。检查只读取公开版本信息，不发送设备密钥或聊天记录。在「设置 → 应用更新」可手动检查和下载。自动检查、自动下载、仅 Wi-Fi 自动下载默认开启。关闭仅 Wi-Fi 后，自动下载可能消耗手机流量。手动使用流量会先征求同意。安装包保存在应用缓存，校验文件大小、SHA-256、包名、签名和版本后可点「立即安装」。按系统提示允许此来源安装，返回应用再次点「立即安装」并确认。点「稍后」可推迟提醒 24 小时。中断后重新打开应用可重试。请勿卸载旧版或清除数据。若提示签名不一致，先停止安装并核对来源。卸载会删除设备身份及未备份的私钥；资产备份无法恢复设备密钥。

**校验**　同时下载发布页里的 `SHA256SUMS`，将它与 APK 放在同一目录，按下文校验。校验失败请勿安装。

## English

1. Use Android 9 or newer with an updated Android System WebView. Open the [latest release](https://github.com/MatrixCoreX/RustClaw-Mobile/releases/latest) and select the APK under **Assets**. Source archives and CI builds are for development.
2. Open the APK from Downloads. If needed, temporarily allow that browser or file manager to install apps. Turn the permission off afterward. Installation requires neither USB debugging nor Developer options.
3. Automatic media tasks are off by default. After binding this phone, opt in once in **Settings → Admin media tasks**. Public posts assigned to this phone download automatically while the app is open. This uses your data and storage. The media site sees your public IP. Use the same settings to stop a download, review activity or turn off access. Leaving stops the current task.
4. Tap **Set up LLM in one tap** in **Settings → LLM allowance** or in model settings. A compatible service with available slots automatically verifies a device signature and issues an allowance. Admins can see public keys and usage and can block individual keys. You can also configure your own provider, model ID and API key. Public media downloads work without a model.
5. Rewards are off on first install. Choose **Settings → Reward settings → Enable rewards** to create or link an account. Back up the asset key offline and keep it private. Review confirmations and transactions in **Assets**. Reopening the app attempts to resume an enabled heartbeat. **Disable rewards** disables automatic resumption.
6. In **Settings → Device checks** you can run local checks independently. **Claim and run one check** requests a single admin check from a compatible built-in node. Keep the app in the foreground. Only status and numeric metrics are returned. Paid tasks are not available.
7. In **Settings → On-device AI**, select a local image or a 16 kHz mono, 16-bit PCM WAV file up to five minutes long. Processing stays on the phone. The APK includes offline models, so consider downloading over Wi-Fi.

**Upgrades**　On launch or return to the foreground, the app checks GitHub first. If GitHub is unavailable or its release is incomplete, it checks the [official website](https://matrixai.one/android/). Use **Download from the official website** if the release page cannot open. Heartbeats to built-in nodes include the CPU architecture for the admin device list. After a successful check it waits 24 hours before checking automatically again. Device keys and chats stay out of the request. Automatic checks, automatic downloads and Wi-Fi only are on by default in **Settings → App updates**. Disabling Wi-Fi only may use mobile data. Manual downloads ask before using metered data. The app verifies the size, SHA-256, package, signer and version. Tap **Install now**, allow installs from this source if prompted, return and tap again to confirm with Android. **Later** pauses reminders for 24 hours. Retry an interrupted download from Settings. Stop if signatures differ. Uninstalling or clearing storage removes device keys and any unbacked-up private keys. Asset backups cannot restore the device identity.

**Delete messages**　Tap **⋯** beside a message to delete that message or the whole exchange. Use **Clear local chat** for all conversations. Deletion is permanent on this phone. Downloaded files are kept.

**Ask about NNI**　Suggestions stay hidden until you tap the empty message box. Three questions appear below it and disappear when you type or tap elsewhere. Tap one to send it, or ask about your mining rewards, total issuance, balances or a swap quote. Follow up with “Yesterday?” for personal rewards. Account queries use your device signature. If a date is outside the last 100 device entries, the result is labeled as linked-account credits and may include other devices. The model selects read-only queries and explains the results. It receives your question and necessary figures, excluding keys and signatures. Usually two model calls are used. If your allowance runs out, set up your own model or wait for the reset. Use the existing controls for heartbeat changes, transfers and trades.

**Phone verification**　No plugin is needed. Some phones require a system network connection to replenish attestation keys. When required by the service, the built-in endpoints receive a hardware certificate chain and a fresh signature. The private key stays on the phone. Checks include the app signer and version, verified boot and certificate validity. Emulators, modified apps, unlocked bootloaders and phones that cannot provide trusted hardware attestation may be ineligible for the model allowance or rewards. Update the official app and system, or use your own model account. Do not relock your bootloader to troubleshoot this.

**Basic checks**　On phones without previous strict verification, if hardware attestation is unsupported, the official app can sign and submit basic checks of the secure key, touchscreen and other features. Qualifying phones participate automatically at weight 1. Obvious emulators and rejected proofs are ineligible. Strict checks still apply to previously verified installations and the included model allowance.

**On this phone**　See Settings → Reward settings → Verification on this phone. All models can try platform attestation. On supported devices the app can try StrongBox if ordinary provisioning is unavailable. Model names do not determine eligibility.

**Blank screen on startup**　On OPPO, other ColorOS phones or older Android versions, install over the existing app. If the recovery screen appears, choose Retry in compatibility mode. If needed, update Android System WebView through system updates or the built-in app store and restart your phone. Keep the app and its data to protect local wallets. USB debugging is not required.

**Wallets and rewards**　Add a K1 key in Assets → Switch account → Import private key. Switching trading wallets in Bancor clears the amount and quote and keeps the same reward account. Use Assets → Rewards → Relink chip to change the account for future rewards. Verify both public keys and your screen lock. No balances move.

**Backups**　Verify your identity under Account & backup for each local wallet. Long-press to select text or tap Copy full private key. The key hides after 60 seconds. Clipboard history or synced copies may persist. Write keys down offline and never share them.

**Restricted connectivity**　No Google account or manual switch is required. Official nodes can verify supported manufacturer hardware evidence. On a temporary provisioning failure, supported systems can reuse a previously verified key to sign a new request for the same app version and purpose while its server record is valid. A first installation or upgrade may still need system connectivity. Keep the app data intact.

### Keep screen on (optional)

**USB debugging can stay off for both screen settings and reward heartbeats.** Heartbeats can continue with the screen off. Power saving or a lost connection may delay them. Check the last confirmation in **Assets → Rewards**.

In the app, open **Settings → Keep screen on**, select your phone brand and choose the option you need.

- **Keep the screen on when unplugged.** This works without Developer options. On Xiaomi, go to **Settings → Lock screen → Sleep** and choose **Never**. On other phones, search Settings for **Screen timeout**, **Sleep** or **Auto screen off**. If only time limits are available, choose the longest one. The screen will still turn off after that interval.
- **Stay awake while charging.** This requires Developer options. Leave USB debugging off. On Xiaomi, go to **About phone → Detailed info and specs**, tap **OS version** or **MIUI version** seven times, then turn on **Stay awake** under **Additional settings → Developer options**. Plug in and unlock the phone. Unplugging restores your usual screen timeout.

If menus differ, check the official manual for your model. Keep your passcode and lock the phone when you step away.

参考手册 / Selected references · [Android](https://developer.android.com/studio/debug/dev-options) · [Xiaomi](https://www.mi.com/global/support/faq/details/KA-168765/) · [Huawei](https://consumer.huawei.com/cn/support/content/zh-cn16125049/) · [Honor](https://www.honor.com/global/support/content/en-us00410323/) · [Samsung](https://www.samsung.com/ca/support/mobile-devices/galaxy-phone-developer-options/) · [OPPO](https://support.oppo.com/au/answer/?aid=neu9332) · [realme](https://www.realme.com/in/support/kw/doc/2104736) · [vivo / iQOO](https://bbs.vivo.com.cn/newbbs/thread/37182655) · [Motorola](https://en-us.support.motorola.com/app/answers/detail/a_id/160067/p/10864) · [ASUS](https://www.asus.com/uk/support/faq/1009474/) · [ZTE](https://support.ztedevices.com/en-us/enter-settings--about-phone--build-number-and-then/) · [Nothing](https://support.nothing.tech/hc/en-us/articles/16770211339281-How-do-I-enable-USB-debugging)

## SHA-256

Download the matching `SHA256SUMS` and APK into the same directory. Only install if the checksum matches.

Linux
```sh
sha256sum -c SHA256SUMS
```

macOS
```sh
shasum -a 256 -c SHA256SUMS
```

Windows PowerShell
```powershell
Get-FileHash -Algorithm SHA256 -Path .\*.apk
Get-Content .\SHA256SUMS
```

正式版签名证书 SHA-256 / Release signing certificate SHA-256
```text
fa2bcb0dc4e57482cc3a0a4544668101ed4843b04be0ab968b820c01c6f179f2
```
