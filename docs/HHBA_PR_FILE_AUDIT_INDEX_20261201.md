# HHBA 未关闭 PR 逐文件复核（2026-12-01）

> 本次在 docs/HHBA_OPEN_PR_CLEANUP_20261201.md 初筛基础上，逐个读取**实际 GitHub changed files**。这是可供复核的文件级风险清单，不代表每行 diff 已逐行证明安全。复用代码必须另建小 PR，禁止批量合并。

- 已核对并关闭旧企业端系列：#70–#79（10 个），保留所有提交与分支。
- 审查对象：上批关停后剩余的 73 个开放 PR。分成五组，每组列出真实 changed files 及风险建议。
- 含官方 JD 证据、原 Word 或安全测试的分支必须比较后单独迁移。
- KEEP_EXTRACT：可能有用，单独提取；HOLD_SECURITY：跨站或敏感权限不可直接合并；HOLD_PRODUCT：已取消功能但仍要留历史；REVIEW：须进一步检查。

## 证据批次

- [批次 1 — 新近 PR / V4 / Word / Agent](HHBA_PR_DIFF_BATCH_1_20261201.md)
- [批次 2 — 公司公共线索与过时搜索](HHBA_PR_DIFF_BATCH_2_20261201.md)
- [批次 3 — 旧插件及匹配架构](HHBA_PR_DIFF_BATCH_3_20261201.md)
- [批次 4A — 自动网申与旧邮箱](HHBA_PR_DIFF_BATCH_4A_20261201.md)
- [批次 4B — 旧账号、静态内容](HHBA_PR_DIFF_BATCH_4B_20261201.md)
- [批次 5A — 企业内容与 Railway](HHBA_PR_DIFF_BATCH_5A_20261201.md)
- [批次 5B — 早期 ATS 与账户架构](HHBA_PR_DIFF_BATCH_5B_20261201.md)

**此 PR 只添加审查证据，不改业务代码和历史 PR 状态。**