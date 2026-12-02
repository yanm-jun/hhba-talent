import {opcpay} from 'opcpay';
// Node 18+ only. Set opcpay_api_key in protected server environment; never paste the key here.
if(!process.env.opcpay_api_key)throw Error('Missing server-only opcpay_api_key');
const pay=new opcpay();
const [caps,product]=await Promise.all([pay.capabilities(),pay.product()]);
console.log(JSON.stringify({provider_configured:caps.provider_configured===true,
 capabilities:{purchase_entry:caps.capabilities?.purchase_entry===true,
 entitlement_query:caps.capabilities?.entitlement_query===true,
 consumption:caps.capabilities?.consumption===true,
 transaction_query:caps.capabilities?.transaction_query===true},
 product:{product_name:product.product_name,capability_status:product.capability_status,
 billing_mode:product.billing_mode,quota_unit:product.quota_unit,
 charging_options:(product.charging_options||[]).map(x=>({sku_id:x.sku_id,
  display_name:x.display_name,price:x.price,currency:x.currency,
  quota_unit:x.quota_unit,quota_amount:x.quota_amount}))}},null,2));
