# HHBA 历史未合并 PR 审查总账（2026-12-01）

> 基准 main `2b35136d167e7501b53a0d0f57740b686d58c0a5`。实际开放 PR 数量：83。以下为**每个 PR 的产品归属初筛**（GitHub 标题、草稿标志及更新时间），不是已完成的 diff 审计。所有开放 PR 均列入台账；不自动合并、不自动关闭。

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
| [#79](https://github.com/yanm-jun/hhba-talent/pull/79) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#78](https://github.com/yanm-jun/hhba-talent/pull/78) | 草稿 | 2026-10-25 | REVIEW_ADMIN | 待逐文件检查 | 检查管理员权限边界和现行监控 |
| [#77](https://github.com/yanm-jun/hhba-talent/pull/77) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#76](https://github.com/yanm-jun/hhba-talent/pull/76) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#75](https://github.com/yanm-jun/hhba-talent/pull/75) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#74](https://github.com/yanm-jun/hhba-talent/pull/74) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#73](https://github.com/yanm-jun/hhba-talent/pull/73) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#72](https://github.com/yanm-jun/hhba-talent/pull/72) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#71](https://github.com/yanm-jun/hhba-talent/pull/71) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
| [#70](https://github.com/yanm-jun/hhba-talent/pull/70) | 草稿 | 2026-10-25 | RETIRE_C_SIDE | 待逐文件检查 | 已取消企业端；核对共享源码后关闭，不合并 |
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
