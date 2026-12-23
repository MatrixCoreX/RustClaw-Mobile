# Android 安装说明 · Installation guide

[下载正式版 APK / Download the signed APK](https://github.com/MatrixCoreX/RustClaw-Mobile/releases/latest) · [English](#english)

## 中文

1. 准备 Android 9 或更新的手机，更新 Android 系统 WebView。打开上方发布页，展开 **Assets**，下载后缀为 `.apk` 的文件。源代码压缩包和 CI 测试包不用于日常安装。
2. 在手机的「下载」中点开 APK。如果系统询问安装来源，仅为打开 APK 的浏览器或文件管理器允许本次安装，完成后关闭该权限。日常使用无需 USB 调试或开发者模式。
3. 首次打开可选择「暂不开启」管理员媒体任务。开启后，导入发给本机的签名任务码会使用本机网络下载文件，来源网站可以看到出口 IP。可在「设置」中关闭和查看记录。
4. 聊天前在「模型设置」填写自己的服务地址、模型名和 API 密钥，或在「设置 → LLM 用量」启用已授权额度。保存公开媒体无需模型。复制一条有权保存的作品分享文案到对话框，点「保存」。
5. 新装后不会自动参加心跳奖励。进入「设置 → 后台心跳 → 开启心跳奖励」，按提示创建账户或绑定已有账户。请离线备份资产私钥，切勿发给他人。在「资产 → 心跳奖励」查看确认状态，实际到账以流水为准。开启后重新打开应用会尝试恢复心跳，点「停止心跳」可关闭自动恢复。
6. 「设置 → 设备巡检」可单独运行本机测试。只有点「领取并运行一次」才会向支持手机巡检的内置节点请求一次管理员任务。请保持应用在前台。巡检只回传状态和数字指标，任务收益尚未上线。
7. 在「设置 → 本地 AI」选择图片或音频，文件在手机上处理。语音支持最长 5 分钟的 16 kHz 单声道、16 位 PCM WAV 文件。安装包包含离线模型，建议用 Wi-Fi 下载。

**更新**　直接安装同一签名的新版本。请勿卸载旧版或清除数据。若提示签名不一致，先停止安装并核对来源。卸载会删除设备身份及未备份的私钥；资产备份无法恢复设备密钥。

**校验**　同时下载发布页里的 `SHA256SUMS`，将它与 APK 放在同一目录，按下文校验。校验失败请勿安装。

## English

1. Use Android 9 or newer with an updated Android System WebView. Open the [latest release](https://github.com/MatrixCoreX/RustClaw-Mobile/releases/latest) and select the APK under **Assets**. Source archives and CI builds are for development.
2. Open the APK from Downloads. If needed, temporarily allow that browser or file manager to install apps. Turn the permission off afterward. USB debugging and developer mode are optional.
3. Choose whether to allow signed admin media invitations. An imported invitation uses your phone’s connection and the media site sees your public IP. Review activity or turn invitations off in Settings.
4. Configure your own provider, model ID and API key in **Model**, or enable a provisioned **LLM allowance** in Settings. To save authorized public media, paste one share message into Chat and tap **Save**. Saving works without a model.
5. Heartbeat rewards are off on first install. Choose **Settings → Background heartbeat → Start heartbeat** to create or link an account. Back up the asset key offline and keep it private. Review confirmations and transactions in **Assets**. Reopening the app attempts to resume an enabled heartbeat. **Stop heartbeat** disables automatic resumption.
6. In **Settings → Device checks** you can run local checks independently. **Claim and run one check** requests a single admin check from a compatible built-in node. Keep the app in the foreground. Only status and numeric metrics are returned. Paid tasks are not available.
7. In **Settings → On-device AI**, select a local image or a 16 kHz mono, 16-bit PCM WAV file up to five minutes long. Processing stays on the phone. The APK includes offline models, so consider downloading over Wi-Fi.

**Upgrades**　Install a newer, identically signed APK over the current version. Stop if signatures differ. Uninstalling or clearing storage removes device keys and any unbacked-up private keys. Asset backups cannot restore the device identity.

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
