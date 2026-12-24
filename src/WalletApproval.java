package one.matrixai.mobile;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import org.json.JSONObject;

/** One asset operation, bound to the exact UTF-8 message shown for device authorization. */
final class WalletApproval {
    private static final String ID = "[0-9a-f]{32}";
    private static final String ADDRESS = "[1-9A-HJ-NP-Za-km-z]{48,52}";
    private static final String CORE = "action schema_version server_identity authorization_mode task_id nonce expires_at_unix";
    private static final String LISTING = "action v network cluster owner id at";
    final String payload, removal, owner, summary;

    private static void require(boolean ok) {
        if (!ok) throw new SecurityException();
    }
    private static String text(JSONObject data, String name) throws Exception {
        Object value = data.get(name);
        require(value instanceof String);
        return (String)value;
    }
    private static long number(JSONObject data, String name) throws Exception {
        Object value = data.get(name);
        require(value instanceof Integer || value instanceof Long);
        return ((Number)value).longValue();
    }
    private static String units(JSONObject data, String name, boolean allowZero) throws Exception {
        String n = text(data, name);
        require(n.matches("0|[1-9][0-9]{0,18}") && Long.parseLong(n) >= (allowZero ? 0 : 1));
        return new BigDecimal(n).movePointLeft(8).stripTrailingZeros().toPlainString();
    }
    private static void fields(JSONObject data, String required, String optional) {
        Set<String> names = new HashSet<>(Arrays.asList(required.split(" ")));
        for (String key : names) require(data.has(key));
        if (!optional.isEmpty()) names.addAll(Arrays.asList(optional.split(" ")));
        for (Iterator<String> it = data.keys(); it.hasNext();) require(names.contains(it.next()));
    }
    private static String inspectListing(JSONObject p, String owner, long now, boolean zh,
                                         boolean withdrawalOnly) throws Exception {
        require(number(p,"v")==1 && "nni-main".equals(p.get("network")) && "nni-cluster-1".equals(p.get("cluster")));
        require(owner.equals(p.get("owner")) && text(p,"id").matches(ID));
        long at = number(p,"at");
        require(at >= now - 300 && at <= now + 300);
        if ("nni_c2c_withdraw".equals(p.get("action"))) {
            fields(p, LISTING, "");
            return (zh ? "下架挂单 " : "Remove listing ") + p.getString("id");
        }
        require(!withdrawalOnly && "nni_c2c_publish".equals(p.get("action")));
        fields(p, LISTING+" expires side asset fiat quantity price country province city district contact method", "");
        require(number(p,"expires")==at+259200 && "USD".equals(p.get("asset")));
        require(text(p,"side").matches("buy|sell") && text(p,"fiat").matches("USD|CNY"));
        require(text(p,"country").matches("[A-Z]{2}") && text(p,"method").matches("wechat|telegram|phone"));
        for (String field : new String[]{"province","city","district","contact"}) {
            String value = text(p,field);
            require(value.length()<=80 && !value.matches("(?s).*[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}].*"));
        }
        boolean sell = "sell".equals(p.get("side"));
        return (sell ? (zh ? "出售 " : "Sell ") : (zh ? "求购 " : "Buy ")) + units(p,"quantity",false)
            + " USD\n" + (zh ? "单价 " : "Unit price ") + units(p,"price",false) + " " + p.getString("fiat")
            + (zh ? "\n公开 3 天 " : "\nPublic for 3 days ") + p.get("method") + " " + p.get("contact")
            + "\n" + p.get("country") + " " + p.get("province") + " " + p.get("city") + " " + p.get("district");
    }
    private static String inspect(JSONObject p, String owner, long now, boolean zh) throws Exception {
        String action = text(p,"action");
        if (action.startsWith("nni_c2c_")) return inspectListing(p,owner,now,zh,false);
        require(number(p,"schema_version")==2 && "nni-server-v1".equals(p.get("server_identity")));
        require("asset_owner".equals(p.get("authorization_mode")) && text(p,"nonce").matches(ID));
        long expires = number(p,"expires_at_unix");
        require(expires > now && expires <= now+600);
        if (action.equals("nni_asset_transfer")) {
            fields(p, CORE+" transfer_id from_asset_owner_pubkey to_asset_owner_pubkey amount_units asset memo",
                "authorization_epoch device_pubkey");
            String recipient = text(p,"to_asset_owner_pubkey");
            require(owner.equals(p.get("from_asset_owner_pubkey")) && !owner.equals(recipient) && recipient.matches(ADDRESS));
            require(text(p,"asset").matches("USD|AIC") && text(p,"task_id").matches("nni-asset-transfer-"+ID)
                && text(p,"transfer_id").matches("asset-transfer-"+ID));
            String memo = text(p,"memo");
            require(!memo.matches("(?s).*[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}].*"));
            return (zh ? "转账 " : "Send ") + units(p,"amount_units",false) + " " + p.getString("asset")
                + (zh ? "\n收款地址\n" : "\nRecipient\n") + "PUB_K1_" + recipient
                + (memo.isEmpty() ? "" : (zh ? "\n备注 " : "\nMemo ") + memo);
        }
        require(action.equals("nni_bancor_trade") && owner.equals(p.get("asset_owner_pubkey")));
        fields(p, CORE+" quote_id asset_owner_pubkey side market_id execution_policy input_units max_fee_bps quoted_fee_units quoted_output_units min_output_units",
            "authorization_epoch device_pubkey quoted_market_version");
        require(text(p,"task_id").matches("nni-bancor-trade-"+ID) && text(p,"quote_id").matches("quote-"+ID));
        require("aic-usd-v1".equals(p.get("market_id")) && "current_reserves_with_min_output".equals(p.get("execution_policy")));
        require(text(p,"side").matches("buy|sell") && number(p,"max_fee_bps")>=0 && number(p,"max_fee_bps")<=10000);
        boolean buy = "buy".equals(p.get("side"));
        String input = units(p,"input_units",false), min = units(p,"min_output_units",false);
        String fee = units(p,"quoted_fee_units",true);
        units(p,"quoted_output_units",false);
        BigInteger quoted = new BigInteger(p.getString("quoted_output_units"));
        BigInteger floor = new BigInteger(p.getString("min_output_units"));
        require(floor.compareTo(quoted)<=0 && floor.compareTo(quoted.multiply(BigInteger.valueOf(995)).divide(BigInteger.valueOf(1000)))>=0);
        require(Long.parseLong(p.getString("quoted_fee_units"))<=Long.parseLong(p.getString("input_units")));
        return (zh ? "支付 " : "Pay ") + input + (buy ? " USD" : " AIC")
            + (zh ? "\n已含手续费 " : "\nFee included ") + fee + (buy ? " USD" : " AIC")
            + (zh ? "\n最少收到 " : "\nMinimum received ") + min + (buy ? " AIC" : " USD");
    }

    WalletApproval(String payload, String removal, String owner, long now, boolean zh) throws Exception {
        require(owner.matches(ADDRESS) && payload.length()<=8192 && removal.length()<=512);
        this.payload=payload;
        this.removal=removal;
        this.owner=owner;
        JSONObject data = new JSONObject(payload);
        String description = inspect(data,owner,now,zh);
        if (!removal.isEmpty()) {
            require("nni_asset_transfer".equals(data.get("action")) && "USD".equals(data.get("asset")));
            description += "\n" + inspectListing(new JSONObject(removal),owner,now,zh,true);
        }
        summary=description;
    }

    JSONObject sign(String secret, long now) throws Exception {
        require(owner.equals(WalletKeys.address(secret)));
        // The same validation runs again after the screen-lock UI returns.
        new WalletApproval(payload,removal,owner,now,false);
        JSONObject result = new JSONObject().put("signature",Identity.ownerSign(secret,payload));
        if (!removal.isEmpty()) result.put("removalSignature",Identity.ownerSign(secret,removal));
        return result;
    }
}
