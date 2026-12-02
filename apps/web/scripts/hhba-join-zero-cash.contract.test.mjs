import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { directionName } from '../functions/_lib/hhba-brand-email.js';

const page = readFileSync(new URL('../src/pages/JoinUsPage.tsx', import.meta.url), 'utf8');
const intake = readFileSync(new URL('../functions/api/join-apply.js', import.meta.url), 'utf8');
const email = readFileSync(new URL('../functions/_lib/hhba-brand-email.js', import.meta.url), 'utf8');
const rolesBlock = page.split('const roles = [')[1].split('] as const;')[0];
const ids = [...rolesBlock.matchAll(/(?:\bid\s*:|"id"\s*:)\s*['"]([a-z-]+)['"]/g)].map(m => m[1]);
const expected = ['tech-lead', 'backend', 'ai-data', 'ai-agent', 'content-growth', 'product', 'international-localization', 'resume-doc', 'payments', 'edge-apply', 'governance', 'other'];

test('12 unique public roles, matching server whitelist and email labels', () => {
  assert.deepEqual([...ids].sort(), [...expected].sort());
  assert.equal(new Set(ids).size, expected.length);
  for(const id of expected) {
    assert.match(intake, new RegExp("'" + id + "'"));
    assert.ok(directionName(id) !== '开放合作方向', id);
  }
  assert.match(email, /content-growth/);
  assert.equal(directionName('ai-agent'), 'AI Agent 与智能工作流工程师');
  assert.equal(directionName('international-localization'), '国际业务与本地化负责人');
  assert.equal(directionName('resume-doc'), 'AI 简历解析与文档工程师');
  assert.equal(directionName('payments'), '支付与商业化工程师');
  assert.equal(directionName('ai-match'), 'AI 匹配与推荐算法工程师'); // Historic IDs
  assert.equal(directionName('business'), '企业合作与商业发展伙伴');
  assert.doesNotMatch(rolesBlock, /DeepSeek|企业端|Top10/);
});

test('all roles grouped exactly once: P0, P1, P2 and open', () => {
  const groups = page.split('const roleGroups = [')[1].split('] as const;')[0];
  const groupIds = [...groups.matchAll(/ids:\s*\[([^\]]+)\]/g)].flatMap(x =>
    [...x[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1]));
  assert.equal(groupIds.length, expected.length);
  assert.deepEqual([...groupIds].sort(), [...expected].sort());
});

test('active recruitment has five P0, four P1 and two reserve directions', () => {
  const active = (rolesBlock.match(/priority:[\"']P0/g) || []).length + (rolesBlock.match(/priority:[\"']P1/g) || []).length;
  // New roles are JSON-style objects, existing roles use compact TS object literals.
  const activeJson = (rolesBlock.match(/"priority": "P1/g) || []).length;
  assert.equal(active + activeJson, 9);
  assert.match(page, /中国与海外岗位资产/);
  assert.match(page, /V5/);
});

test('founding partner invitation offers genuine future equity without fictional benefits', () => {
  assert.doesNotMatch(page, /title: '有竞争力的薪资'/);
  assert.doesNotMatch(page, /title: '六险二金的保障目标'/);
  assert.doesNotMatch(page, /title: '更充分的休息'/);
  assert.doesNotMatch(page, /零现金创业伙伴招募|没有现成福利|零现金阶段/);
  assert.match(page, /创业合伙人招募/);
  assert.match(page, /核心合伙人，共同持股/);
  assert.match(page, /按双方约定落实实际股权/);
  assert.match(page, /公司尚未完成设立/);
  assert.match(page, /若实际形成劳动关系，我们仍会依法支付工资/);
  assert.match(page, /实际持有公司股权/);
  assert.equal((page.match(/join-disclosure-final/g) || []).length, 1);
  assert.doesNotMatch(page, /className="join-role-compensation"/);
  assert.match(page, /VITE_HHBA_JOIN_STATIC_PREVIEW/);
});

test('existing application form and receipt wiring remain intact', () => {
  assert.match(page, /body\.append\('direction', form\.direction\)/);
  assert.match(page, /body\.append\('submissionId', submissionIdRef\.current\)/);
  assert.match(page, /fetch\('\/api\/join-apply'/);
  assert.match(intake, /const DIRECTIONS = new Set/);
  assert.match(intake, /record_saved: recordSaved/);
  assert.match(email, /renderJoinOwnerEmail/);
});
