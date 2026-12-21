# Android mobile agent

Standalone Android app for direct model conversations, NNI assets, simulated heartbeat participation and Bancor. Android 9 or later and a current Android System WebView are required. The display name comes from `configs/product_identity.toml`.

The normal APK sends chat messages to the configured OpenAI-compatible HTTPS endpoint. Configure the base URL, model ID and your own API key. No model key ships with the app. Conversation history is local. NNI requests use a separate fixed service client with no access to the chat authorization header.

Create or import one local K1 account. Back up your private key before uninstalling or clearing app data. Screen-lock confirmation is required to reveal a private key, send funds or execute a trade. Read-only addresses can be inspected independently. Transfers and trades use one-time owner-signed challenges. There is no automatic trade or transfer.

Start heartbeat from Assets to register the simulated device. An app-scoped installation fingerprint, the owner signature and a device signature establish the binding. Subsequent heartbeats require the enrolled key and a fresh process signature. A running foreground service can be stopped from the app or its notification. The OS may suspend or stop it. A signed heartbeat is not remote attestation. Resetting data, replacing the signing certificate or switching Android users may invalidate the binding. Backing up an asset key alone cannot restore an Android Keystore device key.

CI tests the exact commit and builds two APKs. Only the lab variant can reach a loopback test server via USB reverse forwarding. Keep the test app out of production. Before updating a device, sign the verified CI package with the same locally held Android application certificate. Never commit signing material. Run module tests using `npm ci --ignore-scripts` and `npm test`.

## 手机端

只保留模型对话、NNI 资产、心跳奖励和 Bancor。首次使用请在「模型设置」填写服务地址、模型名和自己的 API Key。模型设置与 NNI 账户相互独立。

在「资产」中选择「开启心跳奖励」，或先导入已有资产账户。请设置锁屏密码并离线备份私钥。卸载或清空数据会删除本机的设备密钥，资产私钥备份不能还原设备身份。模拟芯片的奖励权重为真实芯片的 1/100。实际收益以结算流水为准。

停用心跳请点「停止心跳」。系统省电、断网和强制停止可能影响后台心跳。设备指纹用于减少重复领取，无法证明物理设备唯一或程序未经修改。
