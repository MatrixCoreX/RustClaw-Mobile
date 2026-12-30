package one.matrixai.mobile;

import android.app.LocaleManager;
import android.content.Context;
import android.content.res.Resources;
import android.os.Build;
import android.os.LocaleList;
import java.util.Locale;

// Only translate application messages. Keep stored heartbeat status independent of the UI language.
final class UiText {
    static String languageMode(Context app) {
        return app.getSharedPreferences("ui",0).getString("language","system");
    }
    static String resolveLanguage(String mode, Locale primary) {
        if ("zh".equals(mode) || "en".equals(mode)) return mode;
        return "zh".equals(primary.getLanguage()) ? "zh" : "en";
    }
    static String language(Context app) {
        // Use the first system locale, even if a later language matches app resources.
        LocaleList locales=Build.VERSION.SDK_INT>=33 ? app.getSystemService(LocaleManager.class).getSystemLocales()
            : Resources.getSystem().getConfiguration().getLocales();
        return resolveLanguage(languageMode(app), locales.isEmpty() ? Locale.ROOT : locales.get(0));
    }
    static String t(Context app,String message) {
        if(!"en".equals(language(app)) || message==null)return message;
        switch(message) {
        case "不能将资产私钥发送给模型": return "You cannot send an asset private key to the model.";
        case "无法打开发布页，请检查浏览器": return "Unable to open the release page. Check your browser.";
        case "NNI 心跳状态": return "NNI heartbeat status";
        case "NNI 奖励": return "NNI rewards";
        case "关闭奖励": return "Disable rewards";
        case "正在验证本机": return "Verifying this device";
        case "心跳运行中，等待下次确认": return "Heartbeat running. Waiting for the next confirmation.";
        case ChatReply.EXHAUSTED: return "Today's allowance is used up. Set up your own model or wait for the reset.";
        case ChatReply.THROTTLED: return "Too many requests. Try again shortly.";
        case NniReader.INVALID: return "Could not verify the query. Please retry.";
        case RewardAssessment.BLOCKED: return "This device does not qualify for rewards. Use the official app on a physical phone.";
        case RewardAssessment.INCOMPLETE: return "Could not confirm the device key or hardware features. Update the system and retry without clearing app data.";
        case "基础检查通过，已按权重 1 参与本期奖励": return "Basic checks passed. Participating in this period at weight 1.";
        case PhoneProof.DENIED: return "Phone or app verification failed. Use the latest official release on a physical device with a locked bootloader.";
        case PhoneProof.UNSUPPORTED: return "This system cannot currently provide trusted hardware verification. Update the phone system and retry.";
        case PhoneProof.NETWORK: return "This phone needs a connection to renew its hardware attestation keys. Check network access and system updates, then retry.";
        case PhoneProof.RETRY: return "Phone verification is unavailable. Try again later.";
        case "心跳验证未通过": return "Heartbeat verification failed.";
        case "未能核实本次心跳": return "Could not confirm this heartbeat.";
        case "心跳已确认，已参与本期奖励": return "Heartbeat confirmed. Eligible for rewards this round.";
        case "心跳已确认，暂未计入奖励": return "Heartbeat confirmed. Not yet eligible for rewards.";
        case "连接中断，稍后自动重试": return "Connection lost. Retrying automatically.";
        case "需要通过手机锁屏验证，请先设置解锁密码": return "Unlock verification required. Set a screen lock first.";
        case "验证手机身份": return "Verify your identity";
        case "解锁本机资产账户": return "Unlock the local asset account";
        case "连接失败，请检查网络后重试": return "Connection failed. Check your network and try again.";
        case "操作失败，请核对输入或重试": return "Check your entries and try again.";
        case "地址发生跳转，请填写最终服务地址": return "Enter the final service URL without redirects.";
        case "模型授权失败，请检查 API Key": return "Model authentication failed. Check your API key.";
        case "服务响应过大，请稍后重试": return "The response was too large. Try again later.";
        case "请求间隔未到，请稍后重试": return "Please wait before retrying.";
        case "这台设备已经绑定过其他模拟芯片": return "Another simulated chip is already linked to this device.";
        case "信息已下架或过期，请刷新": return "Listing removed or expired. Refresh the list.";
        case "请检查手机时间并重新验证": return "Check the phone clock and verify again.";
        case "请先在奖励设置中绑定本机资产账户": return "Link your local asset account in Reward settings first.";
        case "发布签名校验失败，请核对本机账户": return "Signature invalid. Check your local account.";
        case "已有 10 条发布，请先下架不再需要的信息": return "You have 10 active posts. Remove an old one first.";
        case "请切换至持有私钥的本机账户": return "Switch to the local account holding the private key.";
        case "在售总量超过可用余额，请减少数量或下架其他卖单": return "Your sell posts exceed your balance. Reduce the amount or remove another post.";
        case "C2C 交易服务暂不可用，请稍后重试": return "C2C trading is unavailable. Try again later.";
        case "可用余额不足": return "Insufficient available balance.";
        case "账户尚无记录，请核对地址或等待到账": return "No account activity yet. Check the address or wait for funds.";
        case "确认已过期，请重新获取": return "Confirmation expired. Request a new one.";
        case "金额低于当前可交易数量": return "Amount is below the trade minimum.";
        case "服务未受理，请稍后重试": return "Request declined. Try again later.";
        case "请填写 HTTPS 服务地址和模型名称": return "Enter an HTTPS service URL and model name.";
        case "请为这个地址填写 API Key": return "Enter an API key for this URL.";
        case "管理员已停用本机的 LLM 额度。解除后请重试。": return "The administrator blocked this device’s LLM allowance. Try again after it is unblocked.";
        case "设备名额暂满，请稍后重试": return "No device slots are available. Try again later.";
        case "服务暂未开放自动配置，可使用自己的 API Key": return "Automatic setup is unavailable on this server. You can use your own API key.";
        case "本机尚未获得模型额度，请联系管理员": return "Model access is not enabled for this phone. Contact the administrator.";
        case "请先启用本机额度": return "Enable the device allowance first.";
        case "设备授权校验失败，请重试": return "Could not verify device authorization. Try again.";
        case "请先配置模型": return "Set up a model first.";
        case "未收到模型回复，请检查模型名称和额度": return "No reply. Check your model name and quota.";
        case "模型没有返回文字，请重试": return "The model returned no text. Try again.";
        case "账户密钥无效": return "Invalid account key.";
        case "本机已有资产账户": return "This device already has an asset account.";
        case "请先绑定手机账户": return "Link your local account first.";
        case "请先创建账户": return "Create an account first.";
        case "未能核实绑定结果": return "Could not verify the account link.";
        case "地址格式有误": return "Invalid address format.";
        case "此操作未开放": return "This action is unavailable.";
        case "无法获取本机标识": return "Could not identify this device.";
        case "账户与设备不匹配": return "Account and device do not match.";
        case "绑定校验失败": return "Could not verify the binding request.";
        case "无法保存语言设置，请重试": return "Could not save the language. Try again.";
        case "请填写完整的 HTTPS 节点域名，不含路径或参数": return "Enter an HTTPS domain without a path or query.";
        case "请选择已保存的心跳节点": return "Select a saved heartbeat node.";
        case "该地址已在内置节点中": return "This address is already in the built-in list.";
        case "节点未通过 NNI 网络检查，请核对地址": return "This node failed the NNI network check. Check its address.";
        case "无法保存节点设置，请重试": return "Could not save the node. Try again.";
        case "公钥格式有误": return "Invalid public key.";
        default:
            return message.replace("模型请求失败，状态码 ","Model request failed. HTTP ")
                .replace("服务暂不可用 ","Service unavailable. HTTP ")
                .replace("服务返回异常 ","Invalid response. HTTP ")
                .replace("服务未受理 · ","Request declined · ");
        }
    }
}
