# HHBA 历史未合并 PR 审查总账（2026-12-01）

> 基准 main `2b35136d167e7501b53a0d0f57740b686d58c0a5`。实际开放 PR 数量：83。以下为**每个 PR 的产品归属初筛**（GitHub 标题、草稿标志及更新时间），不是已完成的 diff 审计。均列入台账；后续基于实际差异逐项处理。已关闭的 PR 保留在本次审计快照中。

## 当前工程原则
- 仅保留 C 端 AI 求职导航：企业官网来源、完整简历理解、真实 JD 证据与标记、逐份报告、原 Word 修改、长期档案。
- 企业招聘端与收费暂不做；旧 DeepSeek 方案不得代替现有 V4/V5 主线。
- 自动填写/网申插件须独立审查权限、隐私、可撤销性，不能混入主站。
- 从旧 PR 抽取有价值的公开招聘来源/测试时，必须重新核验真实性；所有已完成报告不可因清理 PR 被删除。
- 关闭 PR **不删除历史 GitHub 分支**，但需有明确关联证据和关闭原因。

## 初筛计数
- REVIEW_CORE_REUSE：14
- HOLD_APPLICATION_SECURITY：13
- RETIRE_LEGACY_AI：12
- REUSE_PUBLIC_SOURCES：12
- RETIRE_C_SIDE：11
- REVIEW_OTHER：9
- REVIEW_UI：4
- REVIEW_AUTH：4
- REVIEW_ADMIN：3
- HOLD_PAYMENT：1

## 全部开放 PR：初步处理建议
| PR | 标志 | 最后更新 | 类别 | 文件差异审查 | 暂定动作 |
|---|---|---|---|---|---|
| [#727](https://github.com/yanm-jun/hhba-talent/pull/727) | 开放 | 2026-11-30 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#593](https://github.com/yanm-jun/hhba-talent/pull/593) | 开放 | 2026-11-26 | REVIEW_ADMIN | 待逐文件检查 | 检查管理员权限边界和现行监控 |
| [#592](https://github.com/yanm-jun/hhba-talent/pull/592) | 开放 | 2026-11-26 | HOLD_PAYMENT | 待逐文件检查 | 付款暂缓，不能并入当前 C 端 |
| [#507](https://github.com/yanm-jun/hhba-talent/pull/507) | 开放 | 2026-11-24 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#501](https://github.com/yanm-jun/hhba-talent/pull/501) | 草稿 | 2026-11-24 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#500](https://github.com/yanm-jun/hhba-talent/pull/500) | 草稿 | 2026-11-23 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#468](https://github.com/yanm-jun/hhba-talent/pull/468) | 开放 | 2026-11-22 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#433](https://github.com/yanm-jun/hhba-talent/pull/433) | 草稿 | 2026-11-21 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#425](https://github.com/yanm-jun/hhba-talent/pull/425) | 草稿 | 2026-11-20 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#424](https://github.com/yanm-jun/hhba-talent/pull/424) | 草稿 | 2026-11-20 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#423](https://github.com/yanm-jun/hhba-talent/pull/423) | 草稿 | 2026-11-20 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#407](https://github.com/yanm-jun/hhba-talent/pull/407) | 草稿 | 2026-11-19 | REVIEW_UI | 待逐文件检查 | 按已确认的原版+简洁视觉逐文件复核 |
| [#406](https://github.com/yanm-jun/hhba-talent/pull/406) | 草稿 | 2026-11-19 | REVIEW_UI | 待逐文件检查 | 按已确认的原版+简洁视觉逐文件复核 |
| [#405](https://github.com/yanm-jun/hhba-talent/pull/405) | 草稿 | 2026-11-21 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#374](https://github.com/yanm-jun/hhba-talent/pull/374) | 开放 | 2026-11-16 | REVIEW_ADMIN | 待逐文件检查 | 检查管理员权限边界和现行监控 |
| [#357](https://github.com/yanm-jun/hhba-talent/pull/357) | 草稿 | 2026-11-15 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#347](https://github.com/yanm-jun/hhba-talent/pull/347) | 草稿 | 2026-11-13 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#340](https://github.com/yanm-jun/hhba-talent/pull/340) | 草稿 | 2026-11-26 | REVIEW_AUTH | 待逐文件检查 | 核对当前单一账户认证和安全 |
| [#339](https://github.com/yanm-jun/hhba-talent/pull/339) | 草稿 | 2026-11-12 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#338](https://github.com/yanm-jun/hhba-talent/pull/338) | 草稿 | 2026-11-12 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#337](https://github.com/yanm-jun/hhba-talent/pull/337) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#336](https://github.com/yanm-jun/hhba-talent/pull/336) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#335](https://github.com/yanm-jun/hhba-talent/pull/335) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#334](https://github.com/yanm-jun/hhba-talent/pull/334) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#333](https://github.com/yanm-jun/hhba-talent/pull/333) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#332](https://github.com/yanm-jun/hhba-talent/pull/332) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#331](https://github.com/yanm-jun/hhba-talent/pull/331) | 草稿 | 2026-11-11 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#330](https://github.com/yanm-jun/hhba-talent/pull/330) | 草稿 | 2026-11-11 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#329](https://github.com/yanm-jun/hhba-talent/pull/329) | 草稿 | 2026-11-11 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#328](https://github.com/yanm-jun/hhba-talent/pull/328) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#327](https://github.com/yanm-jun/hhba-talent/pull/327) | 草稿 | 2026-11-11 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#326](https://github.com/yanm-jun/hhba-talent/pull/326) | 草稿 | 2026-11-11 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#325](https://github.com/yanm-jun/hhba-talent/pull/325) | 草稿 | 2026-11-11 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#319](https://github.com/yanm-jun/hhba-talent/pull/319) | 草稿 | 2026-11-10 | REVIEW_UI | 待逐文件检查 | 按已确认的原版+简洁视觉逐文件复核 |
| [#298](https://github.com/yanm-jun/hhba-talent/pull/298) | 草稿 | 2026-11-08 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#297](https://github.com/yanm-jun/hhba-talent/pull/297) | 草稿 | 2026-11-08 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#287](https://github.com/yanm-jun/hhba-talent/pull/287) | 草稿 | 2026-11-08 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#282](https://github.com/yanm-jun/hhba-talent/pull/282) | 草稿 | 2026-11-07 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#281](https://github.com/yanm-jun/hhba-talent/pull/281) | 草稿 | 2026-11-07 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#280](https://github.com/yanm-jun/hhba-talent/pull/280) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#279](https://github.com/yanm-jun/hhba-talent/pull/279) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#278](https://github.com/yanm-jun/hhba-talent/pull/278) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#277](https://github.com/yanm-jun/hhba-talent/pull/277) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#276](https://github.com/yanm-jun/hhba-talent/pull/276) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#275](https://github.com/yanm-jun/hhba-talent/pull/275) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#274](https://github.com/yanm-jun/hhba-talent/pull/274) | 草稿 | 2026-11-06 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#273](https://github.com/yanm-jun/hhba-talent/pull/273) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#272](https://github.com/yanm-jun/hhba-talent/pull/272) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#271](https://github.com/yanm-jun/hhba-talent/pull/271) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#260](https://github.com/yanm-jun/hhba-talent/pull/260) | 草稿 | 2026-11-06 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#257](https://github.com/yanm-jun/hhba-talent/pull/257) | 草稿 | 2026-11-06 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#186](https://github.com/yanm-jun/hhba-talent/pull/186) | 草稿 | 2026-11-02 | REVIEW_AUTH | 待逐文件检查 | 核对当前单一账户认证和安全 |
| [#184](https://github.com/yanm-jun/hhba-talent/pull/184) | 草稿 | 2026-11-01 | REVIEW_AUTH | 待逐文件检查 | 核对当前单一账户认证和安全 |
| [#183](https://github.com/yanm-jun/hhba-talent/pull/183) | 草稿 | 2026-11-01 | REVIEW_AUTH | 待逐文件检查 | 核对当前单一账户认证和安全 |
| [#126](https://github.com/yanm-jun/hhba-talent/pull/126) | 草稿 | 2026-10-31 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#96](https://github.com/yanm-jun/hhba-talent/pull/96) | 草稿 | 2026-10-30 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#84](https://github.com/yanm-jun/hhba-talent/pull/84) | 草稿 | 2026-10-27 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#83](https://github.com/yanm-jun/hhba-talent/pull/83) | 草稿 | 2026-10-26 | HOLD_APPLICATION_SECURITY | 待逐文件检查 | 浏览器自动网申涉及授权/安全，保持隔离 |
| [#82](https://github.com/yanm-jun/hhba-talent/pull/82) | 草稿 | 2026-10-30 | REVIEW_UI | 待逐文件检查 | 按已确认的原版+简洁视觉逐文件复核 |
| [#80](https://github.com/yanm-jun/hhba-talent/pull/80) | 草稿 | 2026-10-25 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#79](https://github.com/yanm-jun/hhba-talent/pull/79) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 3 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#78](https://github.com/yanm-jun/hhba-talent/pull/78) | 已关闭 | 2026-10-25 | REVIEW_ADMIN | 已核对 9 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#77](https://github.com/yanm-jun/hhba-talent/pull/77) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 17 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#76](https://github.com/yanm-jun/hhba-talent/pull/76) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 17 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#75](https://github.com/yanm-jun/hhba-talent/pull/75) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 16 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#74](https://github.com/yanm-jun/hhba-talent/pull/74) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 18 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#73](https://github.com/yanm-jun/hhba-talent/pull/73) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 16 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#72](https://github.com/yanm-jun/hhba-talent/pull/72) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 15 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#71](https://github.com/yanm-jun/hhba-talent/pull/71) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 16 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#70](https://github.com/yanm-jun/hhba-talent/pull/70) | 已关闭 | 2026-10-25 | RETIRE_C_SIDE | 已核对 7 文件 | 与当前纯 C 端不兼容；已在 PR 单独说明后关闭，分支/历史保留 |
| [#68](https://github.com/yanm-jun/hhba-talent/pull/68) | 草稿 | 2026-10-24 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#66](https://github.com/yanm-jun/hhba-talent/pull/66) | 草稿 | 2026-10-24 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#65](https://github.com/yanm-jun/hhba-talent/pull/65) | 草稿 | 2026-10-24 | REUSE_PUBLIC_SOURCES | 待逐文件检查 | 只提取企业官网公开线索，旧搜索方案不合并 |
| [#63](https://github.com/yanm-jun/hhba-talent/pull/63) | 草稿 | 2026-10-23 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#62](https://github.com/yanm-jun/hhba-talent/pull/62) | 草稿 | 2026-10-22 | REVIEW_OTHER | 待逐文件检查 | 保留等待逐文件差异确认 |
| [#60](https://github.com/yanm-jun/hhba-talent/pull/60) | 开放 | 2026-10-24 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#31](https://github.com/yanm-jun/hhba-talent/pull/31) | 草稿 | 2026-10-20 | RETIRE_LEGACY_AI | 待逐文件检查 | 旧引擎候选，提取有效回归或官方证据后关闭 |
| [#27](https://github.com/yanm-jun/hhba-talent/pull/27) | 草稿 | 2026-10-20 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#5](https://github.com/yanm-jun/hhba-talent/pull/5) | 草稿 | 2026-10-20 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#4](https://github.com/yanm-jun/hhba-talent/pull/4) | 草稿 | 2026-10-18 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#3](https://github.com/yanm-jun/hhba-talent/pull/3) | 草稿 | 2026-10-19 | REVIEW_CORE_REUSE | 待逐文件检查 | 需核对 V4/V5 新主线，差异单独迁移 |
| [#2](https://github.com/yanm-jun/hhba-talent/pull/2) | 草稿 | 2026-10-15 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#1](https://github.com/yanm-jun/hhba-talent/pull/1) | 草稿 | 2026-10-14 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |

## 二次代码审查与执行记录
- 每批最多检查 15–20 个 PR 的 changed files/关键 diff；将文件、是否与主分支重复、需要抽取的片段回写本文档。
- 若发现旧 PR 仍含高价值代码，标记 KEEP_EXTRACT，再创建独立小 PR；不得整单合并。
- 仅对明确已停用且无需迁移的 PR 留评论并关闭；不会删除分支或修改数据库。
- 对超过 100 个变更文件的 PR 必须继续翻页，不能基于第一页直接判断。

## 2026-12-01 实际关闭记录：第一批旧企业端

| 关闭 PR | 已核实的文件变化 | 关闭结论 |
|---|---|---|
| #70 | 7 个，新增 EmployerGrowthHubPage、首页企业成长入口和测试 | 停用的企业成长前台 |
| #71 | 16 个，企业证明材料 apps/api/evidence_*、DB 迁移和审核页面 | 停用的企业端审核 |
| #72 | 15 个，apps/api/feedback_* 与员工反馈收集页面 | 停用的员工反馈产品线 |
| #73 | 16 个，apps/api/scoring_* 与企业评分工作台 | 停用的企业评分 |
| #74 | 18 个，apps/api/appeals_* 与申诉页面、旧权限链路 | 停用的企业申诉 |
| #75 | 16 个，apps/api/improvements_* 与企业改善案例 | 停用的企业成长资料 |
| #76 | 17 个，apps/api/publication_* 与企业公示页面 | 停用的企业发布审批 |
| #77 | 17 个，apps/api/aid_* 与企业帮扶商单 | 停用的企业商业流程 |
| #78 | 9 个，仅旧 ops/legacy-marketplace 管理工作台及测试 | 已替代的企业市场管理后台 |
| #79 | 3 个，旧审核队列 apps/api/admin_workspace_routes.py 与测试 | 已替代的审核员工作台 |

本批共关闭 10 个旧 PR，全部已在各自 PR Conversation 留下实际业务不兼容说明。**未删除 Git 分支、提交、生产数据或已保存的简历/报告**。它们的历史功能可以被单独提取重新审查，但不能直接恢复旧企业端。

## 已核对的其他重要 PR：只留有价值的源代码线索

| PR | 已检查文件范围 | 分类/处理决策 |
|---|---|---|
| #727 | 2 个，CSS 经典工作区视觉 | KEEP_REVIEW，当前样式为基线，不直接合并 |
| #593 | 12 个，V4 公共来源恢复、后台资产与测试 | KEEP_EXTRACT，结合现行公共 JD 缓存逐块复核 |
| #592 | 11 个，支付页、支付凭证和 D1 订单 | HOLD_PAYMENT，用户明确暂不做支付 |
| #507 | 79 个，V4 旧能力和上游限制测试 | KEEP_EXTRACT，不能整体替换现行执行器 |
| #501 | 14 个，OpenAI V2 provider | KEEP_EXTRACT，核对新 V5 适配器和旧认证约束 |
| #500 | 29 个，旧 Clean V2 与 OpenAI 引擎 | RETIRE_CANDIDATE，检查仍适用的上游错误回归 |
| #468 | 9 个，旧 DeepSeek 研究与 Word 测试 | KEEP_EXTRACT_ONLY，研究引擎过时但 Word 测试有价值 |
| #433 | 2 个，Chromium 图标视觉回归 | KEEP_REVIEW，可单独提取自动测试 |
| #425–423 | 14、12、7 个，Admin/Candidate Agent/Skills 草稿 | KEEP_REVIEW，先核对隐私/执行边界 |
| #405 | 至少前 100 个，原 Word 排版及离线测试 | KEEP_EXTRACT，因超出 API 单页容量不关闭 |
| #374 | 7 个，旧金融后台入口和安全测试 | KEEP_REVIEW，保留后台权限风险审查 |
| #357 | 29 个，旧人才检索与 JD 证据原型 | KEEP_EXTRACT，官方来源与证据逻辑可以参考 |
| #347 | 18 个，旧免费推荐缓存引擎 | RETIRE_CANDIDATE，单独审阅隐私和现金成本逻辑 |
| #340 | 89 个，旧管理员密码和监控集成 | KEEP_REVIEW，当前 admin 权限必须逐文件比对 |

备注：文件计数属于 GitHub 当次 PR 改动文件列表；#405 超过单页 100 个必须另查。以上属于证据初步筛查，不代表对所有未关闭 PR 已逐行证明无遗漏。
