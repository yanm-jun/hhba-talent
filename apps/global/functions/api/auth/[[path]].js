// Passwordless international email authentication. No domestic data or secrets.
const cookieName='__Host-hhba_session';
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
export const emailAddress=value=>{
 const s=typeof value==='string'?value.trim().toLowerCase():'';
 return s.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s)?s:null;
};
const tokenValid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const reply=(value,status=200,cookie)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...(cookie?{'Set-Cookie':cookie}:{})}});
export const sameOrigin=request=>new URL(request.url).origin===request.headers.get('Origin')&&request.headers.get('Sec-Fetch-Site')!=='cross-site';
const secretReady=env=>typeof env.INTL_AUTH_RATE_SECRET==='string'&&env.INTL_AUTH_RATE_SECRET.length>=32;
function ready(env,request){
 return env.INTL_EMAIL_AUTH_ENABLED==='1'&&Boolean(env.INTL_ACCOUNTS?.prepare)&&secretReady(env)&&
  typeof env.INTL_RESEND_KEY==='string'&&env.INTL_RESEND_KEY.length>12&&
  typeof env.INTL_FROM_EMAIL==='string'&&env.INTL_FROM_EMAIL.endsWith('@notify.hhba.work')&&
  env.INTL_AUTH_ORIGIN===new URL(request.url).origin&&new URL(request.url).protocol==='https:';
}
async function rate(db,scope,subject,window,max){
 const result=await db.prepare('INSERT INTO international_auth_limits(scope,subject_hash,window,count) VALUES(?,?,?,1) ON CONFLICT(scope,subject_hash,window) DO UPDATE SET count=count+1 WHERE count<?').bind(scope,subject,window,max).run();
 return result.meta.changes===1;
}
const sessionToken=request=>(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
const sessionCookie=(value,seconds)=>cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;
export async function readSession(env,request){
 const raw=sessionToken(request);
 if(!tokenValid(raw)||!env.INTL_ACCOUNTS)return null;
 return env.INTL_ACCOUNTS.prepare('SELECT a.id,a.email FROM international_sessions s JOIN international_accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>?').bind(await hash(raw),Date.now()).first();
}
export async function onRequest({env,request}){
 const action=new URL(request.url).pathname.replace(/\/$/,'').split('/').pop();
 if(action==='status'&&request.method==='GET')return reply({enabled:ready(env,request)});
 if(!ready(env,request))return reply({error:'Email sign-in is not available yet.'},503);
 const db=env.INTL_ACCOUNTS;
 try{
  if(action==='me'&&request.method==='GET'){
   const account=await readSession(env,request);
   return account?reply({account}):reply({error:'Please sign in.'},401);
  }
  if(request.method!=='POST'||!sameOrigin(request)||!(request.headers.get('Content-Type')||'').startsWith('application/json'))return reply({error:'Invalid request.'},403);
  const raw=await request.text();if(raw.length>2048)return reply({error:'Invalid request.'},400);
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Invalid request.'},400)}
  const now=Date.now(),hour=Math.floor(now/3600000),minute=Math.floor(now/60000);
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip)return reply({error:'Request could not be verified.'},403);
  const ipHash=await hash(env.INTL_AUTH_RATE_SECRET+'|ip|'+ip);
  if(action==='send'){
   const email=emailAddress(body?.email);if(!email)return reply({error:'Enter a valid email address.'},400);
   const emailHash=await hash(env.INTL_AUTH_RATE_SECRET+'|email|'+email);
   if(!await rate(db,'send-ip',ipHash,hour,20)||!await rate(db,'send-email',emailHash,hour,5)||!await rate(db,'send-minute',emailHash,minute,1))return reply({error:'Too many requests. Please try again later.'},429);
   const token=random(),tokenHash=await hash(token);
   await db.prepare('INSERT INTO international_login_links(token_hash,email,expires_at) VALUES(?,?,?)').bind(tokenHash,email,now+10*60000).run();
   const link=env.INTL_AUTH_ORIGIN+'/signin.html#token='+token;
   const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.INTL_RESEND_KEY,'Content-Type':'application/json','Idempotency-Key':'intl-login-'+tokenHash},body:JSON.stringify({from:'HHBA <'+env.INTL_FROM_EMAIL+'>',to:[email],subject:'Your HHBA sign-in link',text:'Open this link and confirm your sign-in within 10 minutes: '+link+'\nIf you did not request it, ignore this message.'})}).catch(()=>null);
   if(!response?.ok){await db.prepare('DELETE FROM international_login_links WHERE token_hash=?').bind(tokenHash).run();return reply({error:'Email delivery is temporarily unavailable.'},503)}
   return reply({ok:true});
  }
  if(action==='verify'){
   if(!await rate(db,'verify-ip',ipHash,hour,40)||!tokenValid(body?.token))return reply({error:'The sign-in link is invalid or expired.'},400);
   const tokenHash=await hash(body.token);
   const row=await db.prepare('UPDATE international_login_links SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL AND expires_at>? RETURNING email').bind(now,tokenHash,now).first();
   if(!row)return reply({error:'The sign-in link is invalid or expired.'},401);
   await db.prepare('INSERT OR IGNORE INTO international_accounts(id,email,created_at) VALUES(?,?,?)').bind(crypto.randomUUID(),row.email,now).run();
   const account=await db.prepare('SELECT id,email FROM international_accounts WHERE email=?').bind(row.email).first();
   const token=random();
   await db.prepare('INSERT INTO international_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)').bind(await hash(token),account.id,now+24*3600000).run();
   return reply({ok:true,account},200,sessionCookie(token,86400));
  }
  if(action==='logout'){
   const token=sessionToken(request);
   if(tokenValid(token))await db.prepare('UPDATE international_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL').bind(now,await hash(token)).run();
   return reply({ok:true},200,sessionCookie('',0));
  }
  return reply({error:'Not found.'},404);
 }catch{return reply({error:'Sign-in is temporarily unavailable.'},503)}
}
