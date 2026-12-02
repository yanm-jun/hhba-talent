// Browser code has no merchant secrets and cannot override price or user ID.
import {getRealAuthToken} from './realAuth';
export type HHBAPaymentState={
 ok:boolean;enabled:boolean;
 product?:{name:string;sku_name:string;sku_id:string;price:string;currency:string};
 access?:{remaining:number;allowed:boolean;quota_unit:string};
 purchase_ready?:boolean;
 pending_purchase?:{action_id:string;status:string;purchase_url?:string}|null;
 recovery_task_id?:string|null;
 resume_edits_remaining?:number;
};
const messages:Record<string,string>={
 PAYMENT_NOT_CONFIGURED:'网站支付服务尚未配置完成，暂时无法付款。',
 PAYMENT_MERCHANT_NOT_READY:'一人付商户配置尚未生效。',
 PAYMENT_SKU_NOT_READY:'请先在一人付确认19.90元、1次匹配的次数套餐。',
 PAYMENT_PURCHASE_REQUIRED:'当前匹配次数不足，请先购买。',
 PAYMENT_PURCHASE_PENDING:'原订单正在恢复中，请重试查询。',
 PAYMENT_RESUME_PREVIOUS:'检测到上一次尚未确认的订单，请继续使用原订单。',
 PAYMENT_SERVICE_UNAVAILABLE:'支付服务暂时不可用，已保存的简历不会丢失，请稍后重试。',
 PAYMENT_LOGIN_REQUIRED:'账号登录状态已失效，请重新登录后再查看权益。',
 PAYMENT_IDENTITY_SECRET_MISSING:'支付用户身份配置异常，请联系网站管理员。',
 PAYMENT_PROVIDER_KEY_REJECTED:'商户支付密钥未通过验证，请联系网站管理员。',
 PAYMENT_PROVIDER_NETWORK_ERROR:'支付服务网络连接失败，暂时无法核验权益。',
 PAYMENT_PROVIDER_UPSTREAM_FAILURE:'一人付上游服务暂时不可用，请稍后重试。',
 PAYMENT_PROVIDER_REJECTED:'一人付未接受本次权益查询，暂时无法开始付费匹配。',
 PAYMENT_PROVIDER_RATE_LIMITED:'支付平台正在限流，请稍后再试。',
 PAYMENT_PROVIDER_ENDPOINT_NOT_FOUND:'支付平台权益接口未开放，请联系网站管理员。',
 PAYMENT_PROVIDER_INVALID_RESPONSE:'支付平台返回的数据无法核验，暂时不能启动付费匹配。',
 PAYMENT_PROVIDER_UNEXPECTED_REDIRECT:'支付平台返回了异常跳转，平台已阻止不安全的付款请求。',
 PAYMENT_ACTIVATION_NOT_READY:'收费配置正在生效，请稍后重试。',
 PAYMENT_MATCH_RECOVERY_REQUIRED:'之前的匹配扣次仍需恢复，请继续原来的任务。',
 PAYMENT_PURCHASE_NOT_OPEN:'商户尚未开放支付宝购买入口。',
 PAYMENT_ORDER_COMPLETED:'这笔购买已完成，请重新查看权益，无需重复付款。',
 PAYMENT_TRANSACTION_QUERY_NOT_OPEN:'支付平台暂时无法查询订单结果。',
 PAYMENT_CONSUMPTION_PENDING:'上次扣次正在确认，请恢复原任务，不要重复购买。'
};
async function paymentRequest<T>(path:string,body?:Record<string,unknown>):Promise<T>{
 const token=getRealAuthToken();
 if(!token)throw Error('请先登录 HHBA 求职账号。');
 const response=await fetch('/api/opcpay/'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
  headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})});
 let json:Record<string,unknown>;try{json=await response.json();}catch{throw Error('当前无法连接支付服务。');}
 if(!response.ok||json.ok===false){
  const code=typeof json.error==='string'?json.error:'PAYMENT_INVALID_RESPONSE';
  throw Error(messages[code]||(
   code.startsWith('PAYMENT_')?
   '支付权益查询失败（'+code+'），尚未扣费，请刷新后重试。':
   response.status===401?'登录会话已过期，请重新登录。':'支付接口暂时无法核验，请稍后重试。'
  ));
 }
 return json as T;
}
export const getHHBAPaymentState=()=>paymentRequest<HHBAPaymentState>('state');
export const openHHBAPurchase=(action_id:string)=>paymentRequest<{ok:boolean;status:string;purchase_url?:string;action_id:string}>('purchase',{action_id});

export const queryHHBAPaymentTransaction=(action_id:string)=>paymentRequest<{ok:boolean;status:'PAID'|'PENDING'|'REFUNDED'|'UNKNOWN';checked_at:string|null}>('transaction',{action_id});

export type HHBAPaymentHistory={ok:boolean;orders:Array<{
 action_id:string;status:'NEW'|'UNKNOWN'|'READY'|'FAILED'|'PAID'|'REFUNDED';
 created_at:string;updated_at:string;
}>};
export const getHHBAPaymentHistory=()=>paymentRequest<HHBAPaymentHistory>('history');
