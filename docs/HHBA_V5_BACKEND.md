# HHBA V5 — 独立后端开发与验收规程

## 唯一业务目标

用户明确同意 AI 处理简历后，系统使用官方或可信公开招聘来源发现**真实具体职位**。每个有足够求职相关性的岗位立刻获得一份完整、有简历原文证据的 AI 参考 JD 匹配报告；用户可实时阅读。有效报告数量达到 **20 份**时完成本次任务。具体职位不匹配、链接被确认关闭或报告缺少原文证据均不计入 20 份。仍不足 20 份就继续寻找其他真实来源；**20 不是候选数量或模型联网次数上限**。

* AI 参考 JD 必须写明“并非招聘单位实际要求”；页面只在取得独立证据后才能宣称“企业官方已核验”。
* 不使用商业招聘聚合平台，不编造企业、JD、经历或录用概率。
* 简历正文只发送至用户授权的 AI 供应商，不发送至公开网络搜索；联网搜索只使用非个人化职业摘要。
* 默认推理深度采用已有 API 配置的 medium，可通过环境变量配置；不对 AI 设置固定行业、策略、搜寻批数或候选池容量。
* 已按用户升级后的 Cloudflare Workers 资源规划部署；仍需单独监控模型计费、资源消耗及并发风险，不通过缩小 AI 研究范围规避负载。

## 与 V4 的隔离边界

V5 是新后端，不复用 V4 的分阶段研究队列、两套 leased Worker、报告截断、checkpoint、任务表或 AI 业务判断器。

- 独立 API：`/api/match-v5/*`
- 独立核心：`apps/web/functions/_lib/v5-*.js`
- 独立 D1 表：`hhba_v5_tasks`（仅匿名所有权摘要、任务状态、租约和错误码）
- 独立 R2 命名空间：`v5-secure-tasks/<uuid>`，AES-GCM 加密 CV、候选及报告
- 独立 Workflow 控制：`services/match-background/runner-v5.mjs`，在一个 D1 租约下并发执行默认 2 个报告研究（可配置 1～3），每完成一份立即加密写入 R2，并在 D1 做版本检查点。
- 可复用的底座：现有候选用户登录（Bearer session）、Cloudflare D1/R2、私有 Worker 服务绑定及 OpenAI 中转凭据。*复用底座并非保留 V4 匹配流程*。

V5 仅在 `HHBA_V5_ENABLED=1` 且加密存储及 OpenAI 接口准备就绪时启用，默认关闭。旧前端及正在执行的 V4 用户任务不被替换、清空或迁移。

## V5 后台状态机

```text
Start (consent + candidate session)
    |
    v
PROFILE — one private, non-web AI resume understanding call
    |
    v
SEARCH — independent AI web research of real corporate vacancies
    |
    +--> No new jobs -> durable, increasing idle wait -> SEARCH again
    |
    +--> New concrete candidate -> REPORT
                                  |
                                  +--> public source check (not JD verification)
                                  +--> confirmed 404/410 -> exclude -> next
                                  +--> unknown/JS protected -> note unverified
                                  |
                                  v
                       AI reference JD + CV evidence comparison
                                  |
                                  +--> Declined -> next candidate
                                  +--> Evidence validation fails -> retry
                                  +--> Valid -> encrypted R2 save, progress +=1
                                  |
                                  v
                         If <20, next candidate or SEARCH
                         If 20, COMPLETE
```

No V4-style `WAIT_JOBS` or JD verification gate. No global ranking waits. The explicit count reflects **20 genuine completed content-validated reference reports**, not 20 raw URLs.

## API

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/api/match-v5/status` | Coarse readiness only, no secrets |
| POST | `/api/match-v5/start` | Candidate Bearer + same-origin + JSON, consent + recovery_consent |
| GET | `/api/match-v5/active` | Candidate Bearer |
| GET | `/api/match-v5/history` | Candidate Bearer，保存期限内最近 12 次任务 |
| GET | `/api/match-v5/task?id=<uuid>` | Candidate Bearer, read-only |
| POST | `/api/match-v5/step` | Candidate Bearer, atomic one-step recovery |
| POST | `/api/match-v5/cancel` | Candidate Bearer，停止匹配，保留已保存报告 |
| POST | `/api/match-v5/delete` | Candidate Bearer，永久删除加密数据及任务元数据 |
| POST | `/api/match-v5/background-step` | Workflow HMAC capability only; no public bearer |

Example start request body:

```json
{
  "resume_text": "经用户授权、已抽取的简历正文",
  "role": "区域督导",
  "city": "济南",
  "consent": true,
  "recovery_consent": true
}
```

Response contains `task_id`, target `20`, and `background_scheduled`. Read-only `task` replies include `candidates_found`, `qualified_reports`, `reports` and the actual stage/error. UI must compare against these counters; never substitute AI sampling or arbitrary simulated numbers. Completed reports can be shown before all 20 finish.

## Deployment (NOT automatic in this PR)

1. PR CI must pass: `node --test apps/web/scripts/v5-*.test.mjs`, native web build, and existing V4 regression.
2. Create V5 private table in the same authorized D1 using `apps/web/d1/20261129_v5_backend.sql`. It has no V4 schema mutations.
3. Deploy modified `hhba-match-background` Worker containing `runner-v5.mjs` and new private `/v5/start` route. Preserve existing `MATCH_WORKFLOW`, `MATCH_REGISTRY`, service binding, `workers.dev` disabled and legacy V4 handlers.
4. Confirm Pages and Worker readiness in preview; V5 needs its own 32+ character `HHBA_V5_STORAGE_SECRET` (never replace a V4 encryption key), `HHBA_PRIVATE_RESUMES`, `HHBA_PNVS_AUTH_DB`, OpenAI relay bindings and `HHBA_MATCH_BACKGROUND`.
5. Enable `HHBA_V5_ENABLED=1` in **preview only**, use a consented authorized test resume to verify profile/search/source probe/report/automatic next step; repeat with browser navigation and session cancellation.
6. Enable for a controlled user segment *only after* measured end-to-end 20 reports and UI delivery, monitor failure streaks, cost, uptime and verified/unverified source labels.
7. Retire V4 background execution only after V5 succeeds in production; do not delete historical checkpoints or users.

## Acceptance

- Same resume twice returns one task, no duplicate paid model calls.
- Different applicant cannot view the encrypted report.
- Source closed -> excluded (a blocked HEAD alone does not mean closed).
- Failed model call never increments report count.
- 20 legitimate completed reference reports -> COMPLETE; 20 unsuitable candidate links do not.
- No raw CV in D1, Worker payloads or logs; R2 ciphertext unreadable without environment secret.
- Single D1 lease and renewal prevent simultaneous paid work; retry after interruptions without dropping previous reports.
- Real user page actually shows first completed report before all 20 finish.
- Live metrics distinguish total submissions, reports completed, source verified and user-visible reports.

**Out of scope for first isolated backend PR:** replacing production V4 front-end transport, billing, verified official JD enrichment, and full deployed real-user performance test. These require separate explicit acceptance, not a CI green check.

## Cloudflare Paid upgrade and V5 hardening (2026-11-30)

- Production Pages and private Worker settings now specify a CPU ceiling of 300,000 ms. CPU time differs from wall-clock time; this change alone is not proof of throughput.
- No fixed AI research round cap or candidate pool cap. The default two concurrent report calls are an operational load-safety guard; they may cost more API tokens and can encounter provider rate limits.
- Reports finishing before slower sibling AI calls immediately checkpoint to encrypted R2 and D1 while one task lease remains held.
- Stopping no longer erases the completed reports. Users can view recent owner-scoped history in a separate browser session, and explicitly permanently delete their data.
- The current V5 encrypted-task access retention remains **23 hours from creation**. Permanent archival requires a separate privacy, consent, lifecycle and export implementation; do not market this as indefinite storage.
- Failed Workflow rollover now remains watchdog-recoverable, including old RECOVERY_REQUIRED terminal outputs. The old V4 path is preserved.
- Pages source deployment does **not** automatically deploy the private match-background Worker. Upload all four module files with D1/Workflow bindings intact; then confirm active versions and run consented end-to-end real-user acceptance before declaring the migration complete.

## Additional opt-in capabilities

- `HHBA_V5_STREAM_ENABLED=1` enables native Responses SSE parsing, accepting only a terminal `response.completed` result as a qualified model response. The default non-streaming JSON mode is retained for provider/relay compatibility. Do not switch the production relay without a live SSE integration test.
- `HHBA_V5_PUBLIC_ASSETS_ENABLED=1` reads only OFFICIAL public job hints checked within 24 hours from the existing `HHBA_JOB_JD_DB` asset index. It never imports applicant-level reports or resume data. The candidate source still passes the current V5 URL probe; cached hints are not official current JD confirmation. If the index is missing or empty, independent model research continues.
- Public hint count is distinct from AI research round count. Cache reuse does not create an artificial search total, and never imposes a cap on subsequent AI research.

## Dedicated V5 storage key

The production readiness check exposed that the legacy resume checkpoint secret is not a reliable V5 precondition. V5 now uses `HHBA_V5_STORAGE_SECRET` exclusively for HMAC task identity and AES-GCM state encryption, with domain-separated derivation. Provision an independent cryptographically random value of at least 32 characters as a Pages **secret** in production before deployment. Do not rotate or delete the historical V4 or resume-rewrite keys. Existing V5 task table was empty at migration time. Verify `/api/match-v5/status` reports encrypted storage ready and use the separate read-only production smoke before any real authorized match.

## V5 performance baseline measurement (2026-11-30)

Each applicant's encrypted task snapshot records real task-start, first accepted report and task completion timestamps. It computes first-report latency and total task duration using those timestamps, not interface animation or estimates. It also counts prior failed execution attempts cleared after a successful checkpoint.

The per-stage model usage counters preserve successful provider calls, input/output tokens and request latencies. Monetary cost cannot be calculated reliably without the actual relay price. These metrics are owner-scoped and never write raw CVs to D1 or public logs.

An interrupted final R2 checkpoint can be reconciled to COMPLETE in D1 by the next authorized background step, without repeating the paid model request. Until production users consent and run actual tasks, there is no honest 20-report latency, recovery rate or per-task dollar value to report.


## Dedicated V5 Preview backend (2026-12-09)

The V5 Preview backend is isolated from the production V4/V5 Worker and Workflow. Do not point a Pages Preview service binding at a Worker Preview or the production Worker: Cloudflare service bindings always call the deployed Worker and Workflows, not a sibling Worker's Preview.

- Dedicated V5-only Worker source: `services/match-background/worker-v5-preview.mjs`.
- Dedicated Workflow class/resource: `MatchBackgroundPreviewWorkflow` / `hhba-match-background-preview-workflow`.
- Dedicated metadata-only watchdog D1: `hhba-match-preview-registry-20261209`, bound as `MATCH_REGISTRY`.
- Dedicated Workflow binding: `MATCH_WORKFLOW`. A five-minute cron invokes only the metadata watchdog; it never runs V4.
- Pages Preview binds `HHBA_V5_MATCH_BACKGROUND` to `hhba-match-background-preview`. The existing `HHBA_MATCH_BACKGROUND` binding is not repointed; production continues to use its current binding.
- The Pages V5 API prefers `HHBA_V5_MATCH_BACKGROUND` when present and falls back to `HHBA_MATCH_BACKGROUND` for the existing production deployment.
- The preview Worker receives `HHBA_V5_API_BASE_URL` and only accepts an HTTPS `*.hhba-talent.pages.dev` origin. Pages Preview must additionally set `HHBA_V5_ALLOWED_HOSTS` to the exact branch-alias hostname; do not use a wildcard.
- V5 applicant tasks use the Pages Preview `HHBA_PNVS_AUTH_DB` staging D1 and `HHBA_PRIVATE_RESUMES` preview R2 bucket. The separate watchdog D1 stores only opaque Workflow instance IDs and expiry metadata.
- Set a new, random `HHBA_V5_STORAGE_SECRET` as a Pages Preview secret. Never reuse or rotate the production/V4 secret, and never commit a secret or bearer token.
- Disable the preview Worker's `workers.dev` subdomain and its Preview URLs. It is reachable only through the Pages service binding.
- Keep `HHBA_V5_ENABLED` off until the Worker/Workflow binding, V5 D1 migrations, preview R2, storage secret and exact host allowlist all pass readiness. Then enable it in Preview only.

The existing Pages Preview auth D1 already contains the V5 global admission table. The remaining V5 task, archive, provider operations, public-source, delivery, backpressure, recovery and start-reservation schemas are applied to that Preview D1; provider latency buckets are applied to the Preview metrics D1. No production D1, R2, Worker, Workflow, Pages production config or business switch is changed by this Preview setup.

A green CI result or a successful `/v5/ready` response is not proof of a complete research run. End-to-end acceptance still requires an authorized test account and an explicitly consented test resume, then verification of the first encrypted report, subsequent progress, 20 valid reports, browser navigation, cancellation and recovery. Do not use real customer resumes for synthetic load tests.
