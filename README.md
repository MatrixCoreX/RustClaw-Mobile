# Android mobile agent

Standalone Android app for direct model conversations, NNI assets, simulated heartbeat participation and Bancor. Android 9 or later and a current Android System WebView are required. The display name comes from `configs/product_identity.toml`.

**Settings → Language** defaults to **System**. If the phone’s first language is Chinese, the app and heartbeat notifications use Chinese. All other languages use English. Choose **中文** or **English** to keep a fixed language. Select **System** to follow the phone again. Chat messages stay as written.

In **Settings → Appearance**, choose **Console** for the desktop colors or **Classic green** for the original palette. By default, Console follows the phone’s light or dark mode. Choose **Light** or **Dark** to keep one mode. The phone remembers both choices.

Copy your asset address as `PUB_K1_`. Both prefixed and bare asset keys work for viewing accounts and sending funds. **Assets → Heartbeat rewards** shows and copies the simulated chip public key in NNI Base58 by default, just like the desktop app. You can switch to raw hex. It identifies the phone and cannot receive funds. Viewing it never enrolls a device. Green tiles indicate a recent eligible heartbeat, blue indicates waiting, retrying or ineligibility, and a static gray board indicates a stopped service. Only settled rewards appear as credits.

In **Settings → LLM allowance**, an approved device can activate its own model allowance. The Android device signs the short-lived enrollment challenge using its existing simulated chip and saves the issued credential in private encrypted storage. Only the fixed relay receives it. The allowance view shows remaining calls and the next reset without making a chat request. Switch back to a personal API key under Model settings. No chat is sent during activation.

For a personal key the normal APK sends chat messages to the configured OpenAI-compatible HTTPS endpoint. Configure the base URL, model ID and your own API key. No model key ships with the app. Conversation history is local. NNI requests use a separate client with no access to the chat authorization header.

Bancor shows AIC and USD market reserves separately from the USD funding balance. Both are read-only. Only your own available balance can be traded.

Create or import one local K1 account. Back up your private key before uninstalling or clearing app data. Screen-lock confirmation is required to reveal a private key, send funds or execute a trade. Read-only addresses can be inspected independently. Transfers and trades use one-time owner-signed challenges. There is no automatic trade or transfer.

Use **Settings → NNI heartbeat node** to select one of two built-in nodes or check and use one trusted custom HTTPS origin. Test connection checks the selected node without submitting device information. Node 1 is the default. Each heartbeat uses one node for both the request and verification. Changing nodes takes effect on the next cycle without starting, stopping, or resetting the heartbeat. An active custom node receives the device fingerprint and public key. Its network check cannot establish operator trust. Removing it restores Node 1. Enrollment and financial requests only use built-in nodes.

Start heartbeat from **Settings → Background heartbeat** to register the simulated device. An app-scoped installation fingerprint, the owner signature and a device signature establish the binding. Subsequent heartbeats require the enrolled key and a fresh process signature. A running foreground service can be stopped from the app or its notification. The OS may suspend or stop it. A signed heartbeat is not remote attestation. Resetting data, replacing the signing certificate or switching Android users may invalidate the binding. Backing up an asset key alone cannot restore an Android Keystore device key.

CI tests the exact commit and builds two APKs. Only the lab variant can reach a loopback test server via USB reverse forwarding. Keep the test app out of production. Before updating a device, sign the verified CI package with the same locally held Android application certificate. Never commit signing material. Run module tests using `npm ci --ignore-scripts` and `npm test`.

## 手机端

只保留模型对话、NNI 资产、心跳奖励和 Bancor。已授权的手机可在「设置 → LLM 用量」启用本机额度，查看今日剩余次数和重置时间。也可在「模型设置」填写服务地址、模型名和自己的 API Key。模型设置与 NNI 账户相互独立。

「设置 → 界面语言」默认跟随系统。手机的首选语言为中文时，界面和心跳通知显示中文，其他语言显示英文。手动选择「中文」或「English」后会记住选择，点「跟随系统」可恢复自动切换。对话原文不变。

在「设置 → 外观」选择与桌面端同款的「控制台」或原来的「经典绿」。默认使用「控制台」并跟随系统明暗变化，也可以固定为「浅色」或「深色」。手机会记住这两项选择。

收款请复制 `PUB_K1_` 开头的资产公钥，查看账户和转账也兼容原来的无前缀地址。「资产 → 心跳奖励」默认使用与电脑端一致的 NNI Base58 格式显示和复制模拟芯片公钥，也可切换为原始十六进制。它只用于识别设备，不能收款。查看公钥不会生成新身份。绿色方块表示最近心跳已确认且具备计奖资格，蓝色表示等待、重试或暂未计奖，灰色静止表示已停止。到账以流水为准。

Bancor 走势图下方分别列出市场储备（AIC 和 USD）与资金池余额（USD）。两项仅供查看，买卖时以个人账户的可用余额为准。

在「设置 → NNI 心跳节点」选择内置节点 1（默认）、节点 2，或添加一个可信的自定义 HTTPS 节点。可点「检测连接」检查当前节点，不提交设备信息。切换从下一轮心跳生效，不会重启服务或改变绑定。自定义节点会收到设备公钥与指纹，网络检查不能证明运营方可信。移除正在使用的自定义节点会恢复节点 1。账户绑定、资产和交易只使用内置节点。

在「设置 → 后台心跳」中选择「开启心跳奖励」，或先在资产页导入已有资产账户。「资产 → 心跳奖励」仍显示奖励状态，可点「心跳设置」进入设置页。请设置锁屏密码并离线备份私钥。卸载或清空数据会删除本机的设备密钥，资产私钥备份不能还原设备身份。模拟芯片的奖励权重为真实芯片的 1/100。实际收益以结算流水为准。

停用心跳请点「停止心跳」。系统省电、断网和强制停止可能影响后台心跳。设备指纹用于减少重复领取，无法证明物理设备唯一或程序未经修改。
