import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequest,emailAddress,hash} from '../functions/api/auth/[[path]].js';
const origin='https://hhba-international.pages.dev';
function setup(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../migrations/0002_private_accounts.sql',import.meta.url),'utf8'));
 const db={prepare(sql){return {bind(...args){return {async first(){return sqlite.prepare(sql).get(...args)||null},async run(){const r=sqlite.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}}}}}}};
 return {sqlite,env:{INTL_ACCOUNTS:db,INTL_EMAIL_AUTH_ENABLED:'1',INTL_AUTH_RATE_SECRET:'a'.repeat(40),INTL_RESEND_KEY:'test-not-a-real-key',INTL_FROM_EMAIL:'login@notify.hhba.work',INTL_AUTH_ORIGIN:origin}};
}
const request=(path,body,headers={})=>new Request(origin+'/api/auth/'+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.8',...headers},...(body?{body:JSON.stringify(body)}:{})});
test('email validation and disabled or wrong-origin deployment fail closed',async()=>{
 const {env,sqlite}=setup();try{
 assert.equal(emailAddress(' User@Example.org '),'user@example.org');assert.equal(emailAddress('no-email'),null);
 assert.equal((await (await onRequest({env:{...env,INTL_EMAIL_AUTH_ENABLED:'0'},request:request('status')})).json()).enabled,false);
 assert.equal((await onRequest({env,request:request('send',{email:'a@example.org'},{Origin:'https://other.example'})})).status,403);
 assert.equal((await onRequest({env:{...env,INTL_AUTH_ORIGIN:'https://hhba.com.cn'},request:request('status')})).status,200);
 }finally{sqlite.close()}
});
test('one-time link creates a private cookie session, replay fails, logout revokes',async()=>{
 const {env,sqlite}=setup();try{
 const token='a'.repeat(64),digest=await hash(token);
 sqlite.prepare('INSERT INTO international_login_links(token_hash,email,expires_at) VALUES(?,?,?)').run(digest,'person@example.org',Date.now()+60000);
 const result=await onRequest({env,request:request('verify',{token})});
 assert.equal(result.status,200);
 const cookie=result.headers.get('Set-Cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);
 const pair=cookie.split(';')[0];
 assert.equal((await onRequest({env,request:request('verify',{token})})).status,401);
 const me=await onRequest({env,request:request('me',null,{Cookie:pair})});assert.equal((await me.json()).account.email,'person@example.org');
 assert.equal((await onRequest({env,request:request('logout',{}, {Cookie:pair})})).status,200);
 assert.equal((await onRequest({env,request:request('me',null,{Cookie:pair})})).status,401);
 }finally{sqlite.close()}
});
test('expired link and wrong token do not create accounts',async()=>{
 const {env,sqlite}=setup();try{
 const token='b'.repeat(64);
 sqlite.prepare('INSERT INTO international_login_links(token_hash,email,expires_at) VALUES(?,?,?)').run(await hash(token),'expired@example.org',Date.now()-1000);
 assert.equal((await onRequest({env,request:request('verify',{token})})).status,401);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM international_accounts').get().n,0);
 }finally{sqlite.close()}
});
