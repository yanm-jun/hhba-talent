// HHBA Pages 短信认证纯逻辑单测：node --test apps/web/scripts/real-auth-pnvs.test.mjs
// 只测不依赖 D1 的纯函数；真实 PNVS 调用与 D1 接线留到有 Secret 的预览环境再测，
// 本文件绝不调用短信商、不编造“已发码成功”的结论。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  okPhone,
  okUsername,
  okPassword,
  decideSend,
  sessionValid,
  decideLoginSms,
  sha256Hex,
  hashPassword,
  verifyPassword,
  resetPasswordAndRevokeSessions,
  SEND_COOLDOWN_MS,
} from '../functions/_lib/real-auth.js';
import { PNVS_SIGN_NAME, PNVS_TEMPLATE_CODE, createSmsProvider } from '../functions/_lib/sms-provider.js';
import { AUTH_MAX_JSON_BYTES, candidateMutationAllowed, readBody, onRequest } from '../functions/api/real-auth/[[path]].js';

test('手机号格式：仅中国大陆 11 位、1[3-9] 开头', () => {
  assert.equal(okPhone('13800138000'), true);
  assert.equal(okPhone('12345678901'), false);
  assert.equal(okPhone('1380013800'), false);
  assert.equal(okPhone('138001380000'), false);
  assert.equal(okPhone(''), false);
  assert.equal(okPhone(null), false);
});

test('称呼与密码规则与前端 realAuth.ts 一致', () => {
  assert.equal(okUsername('张三'), true);
  assert.equal(okUsername('a'), false);
  assert.equal(okUsername('1abc'), false);
  assert.equal(okUsername('a-b'), false);
  assert.equal(okUsername('a'.repeat(21)), false);
  assert.equal(okPassword('abc12345'), true);
  assert.equal(okPassword('abcdefgh'), false);
  assert.equal(okPassword('12345678'), false);
  assert.equal(okPassword('a1'), false);
});

test('发码风控：60 秒冷却、手机号 1 小时 5 次、IP 1 小时 20 次', () => {
  const now = 1_000_000_000_000;
  assert.deepEqual(decideSend({ lastSendAtMs: now - SEND_COOLDOWN_MS + 1000, phoneCountLastHour: 0, ipCountLastHour: 0 }, now), { allowed: false, reason: 'COOLDOWN' });
  assert.deepEqual(decideSend({ lastSendAtMs: now - SEND_COOLDOWN_MS, phoneCountLastHour: 5, ipCountLastHour: 0 }, now), { allowed: false, reason: 'PHONE_LIMIT' });
  assert.deepEqual(decideSend({ lastSendAtMs: null, phoneCountLastHour: 0, ipCountLastHour: 20 }, now), { allowed: false, reason: 'IP_LIMIT' });
  assert.deepEqual(decideSend({ lastSendAtMs: null, phoneCountLastHour: 4, ipCountLastHour: 19 }, now), { allowed: true, reason: null });
});

test('注册与登录严格分开：登录验码通过但无账号时拒绝，绝不建号', () => {
  assert.deepEqual(decideLoginSms({ codeOk: false, user: { phone: '13800138000' } }), { error: 'CODE_INVALID_OR_EXPIRED', status: 401 });
  assert.deepEqual(decideLoginSms({ codeOk: true, user: null }), { error: 'USER_NOT_REGISTERED', status: 403 });
  assert.deepEqual(decideLoginSms({ codeOk: true, user: { phone: '13800138000' } }), { error: null, status: 200 });
});

test('会话：过期或已撤销一律无效，未过期未撤销才有效', () => {
  const now = 1_000_000_000_000;
  assert.equal(sessionValid({ revoked: 0, expires_at: new Date(now + 1000).toISOString() }, now), true);
  assert.equal(sessionValid({ revoked: 0, expires_at: new Date(now - 1000).toISOString() }, now), false);
  assert.equal(sessionValid({ revoked: 1, expires_at: new Date(now + 1000).toISOString() }, now), false);
  assert.equal(sessionValid(null, now), false);
});

test('会话只存哈希：SHA-256 确定且不等于原始 token', async () => {
  const token = 'test-token-value';
  const hash = await sha256Hex(token);
  assert.equal(hash, await sha256Hex(token));
  assert.notEqual(hash, token);
  assert.match(hash, /^[a-f0-9]{64}$/);
});

test('密码哈希：正确密码通过、错误密码失败、不同盐结果不同', async () => {
  const a = await hashPassword('abc12345');
  const b = await hashPassword('abc12345');
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('abc12345', a), true);
  assert.equal(await verifyPassword('abc12346', a), false);
  assert.equal(await verifyPassword('abc12345', 'not-a-hash'), false);
});

test('短信商适配器：无 Secret 时明确未配置，绝不假装可发码；PNVS 签名模板固定', () => {
  assert.equal(PNVS_SIGN_NAME, '恒创联众');
  assert.equal(PNVS_TEMPLATE_CODE, '100001');
  const provider = createSmsProvider({});
  assert.equal(provider.configured, false);
  assert.equal(provider.name, 'pnvs');
  const unknown = createSmsProvider({ HHBA_SMS_PROVIDER: 'some-other-vendor' });
  assert.equal(unknown.configured, false);
});

test('重置密码与撤销全部旧会话必须在同一个 D1 batch 中完成', async () => {
  const phone='13800138000', passwordHash='pbkdf2$100000$test-salt$test-hash';
  let batches=0;
  const db={
    prepare(sql){return {bind(...args){return {sql,args}}};},
    async batch(stmts){
      batches++;
      assert.equal(stmts.length,2);
      assert.match(stmts[0].sql,/UPDATE hhba_auth_users SET password_hash=\?/);
      assert.deepEqual(stmts[0].args,[passwordHash,phone]);
      assert.match(stmts[1].sql,/UPDATE hhba_auth_sessions SET revoked=1 WHERE phone=\? AND revoked=0/);
      assert.deepEqual(stmts[1].args,[phone]);
      return [{success:true,meta:{changes:1}},{success:true,meta:{changes:2}}];
    },
  };
  await resetPasswordAndRevokeSessions(db,phone,passwordHash);
  assert.equal(batches,1);
});

test('密码重置若未更新账户或会话撤销失败必须拒绝返回成功', async () => {
  const sqlDb=results=>({
    prepare(sql){return {bind(...args){return {sql,args}}};},
    async batch(){return results;},
  });
  for(const outcomes of [
    [{success:true,meta:{changes:0}},{success:true}],
    [{success:true,meta:{changes:1}},{success:false}],
    null,
  ]){
    await assert.rejects(
      resetPasswordAndRevokeSessions(sqlDb(outcomes),'13800138000','new-hash'),
      e=>e.code==='PASSWORD_RESET_FAILED',
    );
  }
});

test('真实登录接口拒绝跨站、缺失 Origin 与非 JSON 的敏感 POST 请求', async () => {
  const url='https://hhba.work/api/real-auth/login/send-code';
  const make=(headers={})=>new Request(url,{method:'POST',headers:{
    'Content-Type':'application/json','Origin':'https://hhba.work',...headers
  },body:'{"phone":"13800138000"}'});
  assert.equal(candidateMutationAllowed(make()),true);
  assert.equal(candidateMutationAllowed(make({'Sec-Fetch-Site':'same-origin'})),true);
  for(const headers of [
    {'Origin':'https://evil.example'},
    {'Origin':''},
    {'Sec-Fetch-Site':'cross-site'},
    {'Content-Type':'text/plain'}
  ]){
    const request=make(headers);
    assert.equal(candidateMutationAllowed(request),false);
    const response=await onRequest({request,env:{}});
    assert.equal(response.status,403); // must fail before reading D1 or contacting SMS provider
  }
});

test('真实登录接口限制 JSON 字节数，拒绝虚报长度和分块超限', async () => {
  const origin='https://hhba.work';
  const make=(body,extra={})=>new Request(origin+'/api/real-auth/register',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...extra},body
  });
  assert.deepEqual(await readBody(make('{"phone":"13800138000"}')),{phone:'13800138000'});
  assert.deepEqual(await readBody(make('not json')),{});
  const large=' '.repeat(AUTH_MAX_JSON_BYTES+1);
  await assert.rejects(readBody(make(large)),err=>err.code==='REQUEST_TOO_LARGE'&&err.status===413);
  await assert.rejects(readBody(make('{"ok":true}',{'Content-Length':String(AUTH_MAX_JSON_BYTES+1)})),
    err=>err.code==='REQUEST_TOO_LARGE'&&err.status===413);
  assert.deepEqual(await readBody(make('[]')),{});
});
