import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const phone = read('src/pages/PhoneAuthPage.tsx');
const email = read('src/pages/AuthPage.tsx');
const agreement = read('src/components/AccountAgreementConsent.tsx');
const agreementCss = read('src/styles/account-agreement-consent.css');
const terms = read('src/pages/TermsPage.tsx');
const app = read('src/main.tsx');
const v5 = read('src/pages/V5TestPage.tsx');

test('single unchecked-by-default agreement is reusable for login and registration', () => {
  assert.match(agreement, /type="checkbox"/);
  assert.match(agreement, /required/);
  assert.match(agreement, /checked=\{checked\}/);
  assert.match(agreement, /mode === 'login'/);
  assert.match(agreement, /《用户服务协议》/);
  assert.match(agreement, /《隐私政策》/);
  assert.match(agreement, /href="\/terms"/);
  assert.match(agreement, /href="\/privacy"/);
  assert.match(agreement, /target="_blank" rel="noopener noreferrer"/);
  assert.equal((agreement.match(/type="checkbox"/g) || []).length, 1);
  assert.match(agreement, /onChange\(event.target.checked\)/);
  assert.match(agreementCss, /accent-color/);
  assert.match(agreementCss, /:focus-visible/);
});

test('phone and email authentication gate both register and login, reset on mode change', () => {
  for (const page of [phone, email]) {
    assert.match(page, /AccountAgreementConsent mode=\{mode\}/);
    assert.match(page, /useState\(false\)/);
    assert.match(page, /agreementAccepted/);
    assert.match(page, /setAgreementAccepted\(false\)/);
    assert.match(page, /if \(!agreementAccepted\) return setError/);
  }
  assert.match(phone, /const canSubmit = agreementAccepted &&/);
  assert.match(phone, /disabled=\{!canSubmit \|\| busy\}/);
  assert.match(email, /disabled=\{busy \|\| !agreementAccepted\}/);
});

test('agreement document is reachable and describes the real service boundary', () => {
  assert.match(app, /route==='\/terms'/);
  assert.match(app, /TermsPage user=\{user\}/);
  assert.match(terms, /汇方职场用户服务协议/);
  assert.match(terms, /注册、登录/);
  assert.match(terms, /AI/);
  assert.match(terms, /不保证获得面试、录用或特定收入/);
  assert.match(terms, /《隐私政策》/);
});

test('V5 shows one mandatory AI/privacy consent without silently granting permanent archive', () => {
  assert.equal((v5.match(/<label className="v5-consent">/g) || []).length, 1);
  assert.match(v5, /type="checkbox" required checked=\{consent\}/);
  assert.match(v5, /《隐私政策》/);
  assert.match(v5, /AI 简历分析、岗位研究、智能匹配和简历优化/);
  assert.match(v5, /disabled=\{busy\|\|!testsReady\|\|!consent/);
  assert.match(v5, /consent:true,recovery_consent:true,archive_consent:false/);
  assert.match(v5, /\/archive','POST',\{task_id:taskId,archive_consent:true\}/);
  assert.match(v5, /listAllV5Archives\(\)/);
  assert.match(v5, /listAllV5TemporaryHistory\(\)/);
  assert.doesNotMatch(v5, /setArchiveConsent|archiveConsent|可选：我单独授权/);
});
