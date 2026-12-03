// Pages Functions route: merchant read-only discovery, purchase recovery, user access.
// This API NEVER trusts a client user ID, amount, price, SKU or redirect address.
import {paymentEnabled,paymentConfigured,paymentCredentialsConfigured,paymentIdentity,paymentProfile,paymentAccess,payApi,jsonPay,failPay,findMatchSku} from '../../_lib/opcpay-bridge.js';
const originOk=request=>{
 const u=new URL(request.url);
 return request.headers.get('Origin')===u.origin&&request.headers.get('Sec-Fetch-Site')!=='cross-site';
};
const goodAction=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{16,80}$/.test(x);
const healthyUrl=u=>{try{const x=new URL(u);return (x.protocol==='https:'||x.protocol==='alipays:')&&!x.username&&!x.password;}catch{return false;}};
const now=()=>new Date().toISOString();
// Bounded *streaming* JSON read. Do not buffer arbitrary authenticated request bodies
// before enforcing the limit: oversized requests must be rejected before allocation.
export const PAYMENT_JSON_MAX_BYTES=4096;
export async function readPaymentJson(request){
  const declared=request.headers.get('Content-Length');
  if(declared!==null&&(!/^\\d+$/.test(declared)||Number(declared)>PAYMENT_JSON_MAX_BYTES))
    throw Error('PAYMENT_BODY_TOO_LARGE');
  if(!request.body)throw Error('PAYMENT_BODY_MISSING');
  const reader=request.body.getReader(),parts=[];
  let size=0;
  for(;;){
    const step=await reader.read();
    if(step.done)break;
    size+=step.value.byteLength;
    if(size>PAYMENT_JSON_MAX_BYTES){
      await reader.cancel();
      throw Error('PAYMENT_BODY_TOO_LARGE');
    }
    parts.push(step.value);
  }
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('PAYMENT_BODY_INVALID');
  return data;
}

export async function onRequest({request,env}){
 const route=new URL(request.url).pathname.slice('/api/opcpay'.length).replace(/\/$/,'')||'/';
 if(!['/catalog','/state','/history','/purchase','/transaction'].includes(route))return jsonPay({ok:false,error:'NOT_FOUND'},404);
 // Public, read-only merchant readiness. No user IDs or payment operations.
 // Exposes only product viability and capability booleans, never credentials.
 if(route==='/catalog'){
  if(request.method!=='GET')return jsonPay({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  if(!paymentCredentialsConfigured(env))return jsonPay({ok:true,configured:false,ready:false});
  try{
   const [caps,product]=await Promise.all([payApi(env,'/capabilities'),payApi(env,'/product')]);
   // Read-only upstream entitlement health probe for a synthetic, never
   // billable account. Does not purchase, consume, disclose a real user, or
   // reveal provider response bodies. Only executes on an explicit request.
   let accessProbe;
   if(new URL(request.url).searchParams.get('probe_access')==='1'){
    try{
     const access=await paymentAccess(env,'0000000000000000000000000000000000000000000000000000000000000000');
     accessProbe={ok:true,received_decision:typeof access?.decision==='string',
      returned_quota_unit:typeof access?.quota_unit==='string'};
    }catch(e){accessProbe={ok:false,code:/^PAYMENT_[A-Z_]+$/.test(e?.code||'')?e.code:'PAYMENT_PROVIDER_ERROR'};}
   }
   const sku=findMatchSku(product),enabled=product?.capability_status==='ENABLED'&&
    product?.billing_mode==='QUANTITY'&&product?.quota_unit==='COUNT'&&!!sku;
   return jsonPay({ok:true,configured:caps.provider_configured===true,
    ready:caps.provider_configured===true&&caps.capabilities?.entitlement_query===true&&
      caps.capabilities?.purchase_entry===true&&caps.capabilities?.consumption===true&&enabled,
    capabilities:{entitlement_query:caps.capabilities?.entitlement_query===true,
      purchase_entry:caps.capabilities?.purchase_entry===true,
      consumption:caps.capabilities?.consumption===true,
      transaction_query:caps.capabilities?.transaction_query===true},
    ...(accessProbe?{access_probe:{...accessProbe,
      identity_secret_ready:typeof env?.HHBA_OPCPAY_IDENTITY_SECRET==='string'&&env.HHBA_OPCPAY_IDENTITY_SECRET.length>=32}}:{}),
    product:{enabled,billing_mode:product?.billing_mode||null,quota_unit:product?.quota_unit||null,
      selected_sku:sku?{sku_id:sku.sku_id,price:sku.price,currency:sku.currency,quota_amount:sku.quota_amount}:null}});
  }catch(e){
   const allowed=new Set(['PAYMENT_PROVIDER_NETWORK_ERROR','PAYMENT_PROVIDER_KEY_REJECTED',
    'PAYMENT_PROVIDER_ENDPOINT_NOT_FOUND','PAYMENT_PROVIDER_RATE_LIMITED',
    'PAYMENT_PROVIDER_UPSTREAM_FAILURE','PAYMENT_PROVIDER_REJECTED',
    'PAYMENT_PROVIDER_UNEXPECTED_REDIRECT',
    'PAYMENT_PROVIDER_INVALID_RESPONSE']);
   return jsonPay({ok:false,error:allowed.has(e?.code)?e.code:'PAYMENT_READONLY_PREFLIGHT_UNAVAILABLE'},503);
  }
 }
 if(!paymentEnabled(env))return jsonPay({ok:true,enabled:false});
 if(!paymentConfigured(env))return jsonPay({ok:false,enabled:true,error:'PAYMENT_NOT_CONFIGURED'},503);
 if(request.method!==(['/state','/history'].includes(route)?'GET':'POST'))return jsonPay({ok:false,error:'METHOD_NOT_ALLOWED'},405);
 if(request.method==='POST'&&(!originOk(request)||!(request.headers.get('Content-Type')||'').startsWith('application/json')))
  return jsonPay({ok:false,error:'ORIGIN_REQUIRED'},403);
 let identity;try{identity=await paymentIdentity(env,request);}catch(e){
  // Do not hide an operator configuration fault behind “please log in”.
  // Neither the key nor the phone/token are returned to the client or log.
  if(e?.code==='PAYMENT_IDENTITY_SECRET_MISSING')
   return jsonPay({ok:false,error:'PAYMENT_IDENTITY_SECRET_MISSING'},503);
  return jsonPay({ok:false,error:'PAYMENT_LOGIN_REQUIRED'},401);
 }
 const userId=identity.id,db=env.HHBA_PNVS_AUTH_DB;
 try{
  if(route==='/history'){
   const rows=await db.prepare("SELECT action_id,status,sku_id,created_at,updated_at FROM hhba_opcpay_purchases WHERE user_id=? ORDER BY created_at DESC LIMIT 8").bind(userId).all();
   return jsonPay({ok:true,orders:(rows.results||[]).map(r=>({
     action_id:r.action_id,status:r.status,created_at:r.created_at,updated_at:r.updated_at
   }))});
  }
  if(route==='/state'){
   const [{product,capabilities,sku},access,latest,matches,edits]=await Promise.all([
    paymentProfile(env),paymentAccess(env,userId),
    db.prepare("SELECT id,action_id,sku_id,status,purchase_url,updated_at FROM hhba_opcpay_purchases WHERE user_id=? AND status IN ('NEW','UNKNOWN','READY') ORDER BY created_at DESC LIMIT 1").bind(userId).first(),
    db.prepare("SELECT task_id FROM hhba_opcpay_matches WHERE user_id=? AND status IN ('NEW','UNKNOWN','CONFIRMED') ORDER BY created_at DESC LIMIT 1").bind(userId).first(),
    db.prepare("SELECT (SELECT COUNT(*) FROM hhba_opcpay_matches WHERE user_id=? AND status='STARTED') AS matches,(SELECT COUNT(*) FROM hhba_opcpay_edit_operations WHERE user_id=? AND status IN ('IN_PROGRESS','PARTIAL','COMPLETED')) AS edits").bind(userId,userId).first()
   ]);
   let pending=latest;
   // A consumed package can have zero current quota even though its original
   // purchase was paid. Never keep linking that settled READY order forever.
   if(latest?.status==='READY'&&capabilities.capabilities?.transaction_query===true&&
       Date.now()-Date.parse(latest.updated_at)>=15000){
    try{
     const observed=await payApi(env,'/transactions/query',{user_id:userId,idempotency_key:latest.id});
     if(observed.status==='PAID'||observed.status==='REFUNDED'){
      await db.prepare('UPDATE hhba_opcpay_purchases SET status=?,updated_at=? WHERE id=? AND status=?')
       .bind(observed.status,now(),latest.id,'READY').run();
      pending=null;
     }else{
      await db.prepare('UPDATE hhba_opcpay_purchases SET updated_at=? WHERE id=? AND updated_at=?')
       .bind(now(),latest.id,latest.updated_at).run();
     }
    }catch{/* Provider unavailable: retain the original purchase for later recovery. */}
   }
   return jsonPay({ok:true,enabled:true,product:{name:product.product_name,billing_mode:product.billing_mode,
    sku_id:sku.sku_id,sku_name:sku.display_name,price:sku.price,currency:sku.currency},
    access:{remaining:Number(access.remaining)||0,allowed:access.access_granted===true,
     quota_unit:access.quota_unit},
    purchase_ready:capabilities.capabilities?.purchase_entry===true,
    pending_purchase:pending?{action_id:pending.action_id,status:pending.status,
     ...(pending.status==='READY'&&healthyUrl(pending.purchase_url)?{purchase_url:pending.purchase_url}:{})}:null,
    recovery_task_id:matches?.task_id||null,
    resume_edits_remaining:Math.max(0,3*Number(edits?.matches||0)-Number(edits?.edits||0))});
  }
  let body;try{body=await readPaymentJson(request);}catch{return jsonPay({ok:false,error:'INVALID_REQUEST'},400);}
  if(!goodAction(body?.action_id))return jsonPay({ok:false,error:'INVALID_ACTION_ID'},400);
  if(route==='/purchase'){
   const {capabilities,sku}=await paymentProfile(env);
   if(!capabilities.capabilities?.purchase_entry)throw failPay('PAYMENT_PURCHASE_NOT_OPEN',503);
   let row=await db.prepare("SELECT * FROM hhba_opcpay_purchases WHERE user_id=? AND action_id=?").bind(userId,body.action_id).first();
   if(!row){
    const existing=await db.prepare("SELECT action_id FROM hhba_opcpay_purchases WHERE user_id=? AND status IN ('NEW','UNKNOWN','READY') ORDER BY created_at DESC LIMIT 1").bind(userId).first();
    if(existing){
     const previous=await db.prepare('SELECT * FROM hhba_opcpay_purchases WHERE user_id=? AND action_id=?').bind(userId,existing.action_id).first();
     // Never infer that a specific order was paid merely from available quota.
     // When the previous order was truly verified PAID/REFUNDED, clear it for a new purchase.
     if(previous?.status==='READY'&&capabilities.capabilities?.transaction_query===true&&
        Date.now()-Date.parse(previous.updated_at)>=15000){
      try{
       const observed=await payApi(env,'/transactions/query',{user_id:userId,idempotency_key:previous.id});
       if(observed.status==='PAID'||observed.status==='REFUNDED')
        await db.prepare('UPDATE hhba_opcpay_purchases SET status=?,updated_at=? WHERE id=?').bind(observed.status,now(),previous.id).run();
       else await db.prepare('UPDATE hhba_opcpay_purchases SET updated_at=? WHERE id=?').bind(now(),previous.id).run();
      }catch{/* Preserve the original purchase if the verification service is unavailable. */}
     }
     const remaining=await db.prepare("SELECT action_id FROM hhba_opcpay_purchases WHERE user_id=? AND status IN ('NEW','UNKNOWN','READY') LIMIT 1").bind(userId).first();
     if(remaining)return jsonPay({ok:false,error:'PAYMENT_RESUME_PREVIOUS',action_id:remaining.action_id},409);
    }
    const id='hhba-purchase-'+crypto.randomUUID(),callbackURL='https://hhba.work/candidate/match?opcpay_return=1',date=now();
    await db.prepare("INSERT OR IGNORE INTO hhba_opcpay_purchases (id,user_id,action_id,sku_id,callback_url,status,created_at,updated_at) VALUES (?,?,?,?,?,'NEW',?,?)")
     .bind(id,userId,body.action_id,sku.sku_id,callbackURL,date,date).run();
    row=await db.prepare("SELECT * FROM hhba_opcpay_purchases WHERE user_id=? AND action_id=?").bind(userId,body.action_id).first();
   }
   if(row.sku_id!==sku.sku_id)return jsonPay({ok:false,error:'PAYMENT_SKU_CHANGED'},409);
   if(row.status==='READY'&&healthyUrl(row.purchase_url)){
    if(capabilities.capabilities?.transaction_query===true&&Date.now()-Date.parse(row.updated_at)>=15000){
     try{
      const observed=await payApi(env,'/transactions/query',{user_id:userId,idempotency_key:row.id});
      if(observed.status==='PAID'||observed.status==='REFUNDED'){
       await db.prepare('UPDATE hhba_opcpay_purchases SET status=?,updated_at=? WHERE id=?')
        .bind(observed.status,now(),row.id).run();
       return jsonPay({ok:false,error:'PAYMENT_ORDER_COMPLETED'},409);
      }
      await db.prepare('UPDATE hhba_opcpay_purchases SET updated_at=? WHERE id=? AND updated_at=?')
       .bind(now(),row.id,row.updated_at).run();
     }catch{/* Do not lose the original purchase when provider verification fails. */}
    }
    return jsonPay({ok:true,status:'READY',purchase_url:row.purchase_url,action_id:row.action_id});
   }
   if(row.status==='FAILED')return jsonPay({ok:false,error:'PAYMENT_PURCHASE_FAILED'},409);
   if(row.status==='PAID'||row.status==='REFUNDED')return jsonPay({ok:false,error:'PAYMENT_ORDER_COMPLETED'},409);
   // If a response was lost, prefer querying the ORIGINAL purchase intent.
   let result;
   if(row.status!=='NEW'){
    try{const q=await payApi(env,'/purchase/query',{user_id:userId,idempotency_key:row.id});result=q.response;}
    catch{/* Safe to retry exact same original parameters below. */}
   }
   if(!result||result.status!=='READY'){
    try{result=await payApi(env,'/purchase',{user_id:userId,idempotency_key:row.id,sku_id:row.sku_id,callback_url:row.callback_url});}
    catch{
     await db.prepare("UPDATE hhba_opcpay_purchases SET status='UNKNOWN',updated_at=? WHERE id=?").bind(now(),row.id).run();
     return jsonPay({ok:false,error:'PAYMENT_PURCHASE_PENDING',action_id:row.action_id},503);
    }
   }
   if(result.status==='READY'&&healthyUrl(result.purchase_url)){
    await db.prepare("UPDATE hhba_opcpay_purchases SET status='READY',purchase_url=?,updated_at=? WHERE id=?")
     .bind(result.purchase_url,now(),row.id).run();
    return jsonPay({ok:true,status:'READY',purchase_url:result.purchase_url,action_id:row.action_id});
   }
   await db.prepare("UPDATE hhba_opcpay_purchases SET status='UNKNOWN',updated_at=? WHERE id=?").bind(now(),row.id).run();
   return jsonPay({ok:false,error:'PAYMENT_PURCHASE_PENDING',action_id:row.action_id},503);
  }
  const row=await db.prepare("SELECT * FROM hhba_opcpay_purchases WHERE user_id=? AND action_id=?").bind(userId,body.action_id).first();
  if(!row)return jsonPay({ok:false,error:'PAYMENT_ORDER_NOT_FOUND'},404);
  const {capabilities}=await paymentProfile(env);
  if(capabilities.capabilities?.transaction_query!==true)return jsonPay({ok:false,error:'PAYMENT_TRANSACTION_QUERY_NOT_OPEN'},503);
  // The verified observation is not a synchronous Alipay lookup; throttle
  // provider polling to at least 15 seconds per purchase in this D1 ledger.
  const cutoff=Date.now()-15000;
  if(row.status==='READY'&&Date.parse(row.updated_at)>cutoff)
   return jsonPay({ok:true,status:'UNKNOWN',checked_at:null,action_id:row.action_id});
  const updated=await db.prepare('UPDATE hhba_opcpay_purchases SET updated_at=? WHERE id=? AND updated_at=?')
   .bind(now(),row.id,row.updated_at).run();
  if(updated.meta?.changes!==1)return jsonPay({ok:true,status:'UNKNOWN',checked_at:null,action_id:row.action_id});
  const result=await payApi(env,'/transactions/query',{user_id:userId,idempotency_key:row.id});
  if(result.status==='PAID'||result.status==='REFUNDED')
   await db.prepare('UPDATE hhba_opcpay_purchases SET status=?,updated_at=? WHERE id=?').bind(result.status,now(),row.id).run();
  // State is a recent provider observation, not authorization to use the service.
  return jsonPay({ok:true,status:['PAID','PENDING','REFUNDED','UNKNOWN'].includes(result.status)?result.status:'UNKNOWN',
    checked_at:result.checked_at||null,action_id:row.action_id});
 }catch(e){
  const code=/^PAYMENT_[A-Z_]+$/.test(e?.code||'')?e.code:'PAYMENT_SERVICE_UNAVAILABLE';
  // Stable category only; never print phone, user ID, tokens, upstream response or key.
  if(route==='/state')console.warn('HHBA_OPCPAY_STATE_CHECK_FAILED',JSON.stringify({code}));
  return jsonPay({ok:false,error:code},e?.status||503);
 }
}
