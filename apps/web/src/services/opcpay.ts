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
 PAYMENT_SERVICE_UNAVAILABLE:'支付服务暂时不可用，请稍后重试。'
};
async function paymentRequest<T>(path:string,body?:Record<string,unknown>):Promise<T>{
 const token=getRealAuthToken();
 if(!token)throw Error('请先登录 HHBA 求职账号。');
 const response=await fetch('/api/opcpay/'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',
  headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})});
 let json:Record<string,unknown>;try{json=await response.json();}catch{throw Error('当前无法连接支付服务。');}
 if(!response.ok||json.ok===false)throw Error(messages[String(json.error)]||'支付权益尚未确认，请稍后重试。');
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
