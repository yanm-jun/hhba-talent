# 批次 2：真实 JD 原型、公开企业招聘来源候选与旧搜索

> 已阅读每个 PR 的实际 changed files。旧来源列表只能当作候选；公司官方招聘入口须独立核实，不应宣称这些旧 PR 中的所有链接仍有效。

## PR #357 — KEEP_EXTRACT：真实 JD 提取与来源证据可复用，旧人才搜索引擎不合并
https://github.com/yanm-jun/hhba-talent/pull/357 · 文件数 29

- modified: `.github/workflows/hhba-cloudflare-resume-matching-p0.yml` (+30/-1)
- added: `.github/workflows/hhba-talent-search-live-benchmark.yml` (+56/-0)
- added: `apps/web/d1/0020_talent_official_source_proofs.sql` (+74/-0)
- added: `apps/web/functions/_lib/talent-search-career-graph.js` (+208/-0)
- added: `apps/web/functions/_lib/talent-search-employer-store.js` (+120/-0)
- added: `apps/web/functions/_lib/talent-search-evidence-fit.js` (+171/-0)
- added: `apps/web/functions/_lib/talent-search-jd-extract.js` (+244/-0)
- added: `apps/web/functions/_lib/talent-search-official-proof.js` (+380/-0)
- added: `apps/web/functions/_lib/talent-search-orchestrator.js` (+401/-0)
- added: `apps/web/functions/_lib/talent-search-page-reader.js` (+217/-0)
- added: `apps/web/functions/_lib/talent-search-providers.js` (+706/-0)
- added: `apps/web/functions/_lib/talent-search-verifier-pipeline.js` (+153/-0)
- modified: `apps/web/scripts/demo-account.contract.test.mjs` (+1/-1)
- modified: `apps/web/scripts/match-native-web.contract.test.mjs` (+1/-1)
- modified: `apps/web/scripts/resume-match-cloudflare.contract.test.mjs` (+3/-1)
- added: `apps/web/scripts/talent-search-career-graph.contract.test.mjs` (+209/-0)
- added: `apps/web/scripts/talent-search-complete-poc.contract.test.mjs` (+119/-0)
- added: `apps/web/scripts/talent-search-employer-store.contract.test.mjs` (+157/-0)
- added: `apps/web/scripts/talent-search-endtoend.contract.test.mjs` (+155/-0)
- added: `apps/web/scripts/talent-search-evidence-fit.contract.test.mjs` (+197/-0)
- added: `apps/web/scripts/talent-search-jd-extract.contract.test.mjs` (+178/-0)
- added: `apps/web/scripts/talent-search-live-benchmark.contract.test.mjs` (+111/-0)
- added: `apps/web/scripts/talent-search-live-benchmark.mjs` (+147/-0)
- added: `apps/web/scripts/talent-search-official-proof.contract.test.mjs` (+236/-0)
- added: `apps/web/scripts/talent-search-orchestrator.contract.test.mjs` (+246/-0)
- added: `apps/web/scripts/talent-search-page-reader.contract.test.mjs` (+167/-0)
- added: `apps/web/scripts/talent-search-providers.contract.test.mjs` (+400/-0)
- added: `apps/web/scripts/talent-search-verifier-pipeline.contract.test.mjs` (+149/-0)
- added: `docs/HHBA_TALENT_INTELLIGENCE_ENGINE_AUDIT_PLAN_20261115.md` (+385/-0)

## PR #347 — RETIRE_CANDIDATE：旧免费 AI/预算缓存架构，先保留隐私和回归证据
https://github.com/yanm-jun/hhba-talent/pull/347 · 文件数 18

- modified: `.github/workflows/hhba-cloudflare-resume-matching-p0.yml` (+2/-1)
- added: `.github/workflows/hhba-free-resume-profile.yml` (+47/-0)
- added: `apps/web/d1/0026_free_resume_profile_cache.sql` (+26/-0)
- added: `apps/web/d1/0027_free_ai_budget_and_recommendation_cache.sql` (+32/-0)
- modified: `apps/web/functions/_lib/apply-ai-suggest.js` (+2/-1)
- added: `apps/web/functions/_lib/free-ai-provider.js` (+130/-0)
- added: `apps/web/functions/_lib/free-resume-profile.js` (+144/-0)
- added: `apps/web/functions/api/match-free/[[path]].js` (+246/-0)
- modified: `apps/web/functions/api/match-native/[[path]].js` (+40/-13)
- modified: `apps/web/functions/api/match/[[path]].js` (+1/-0)
- modified: `apps/web/functions/api/match/discover.js` (+2/-0)
- added: `apps/web/scripts/free-ai-endtoend.contract.test.mjs` (+170/-0)
- added: `apps/web/scripts/free-ai-match.contract.test.mjs` (+126/-0)
- added: `apps/web/scripts/free-resume-profile-cache.contract.test.mjs` (+135/-0)
- modified: `apps/web/src/pages/CandidateMatchPage.tsx` (+26/-13)
- modified: `apps/web/src/services/resumeMatch.ts` (+45/-5)
- added: `docs/HHBA_FREE_RESUME_PARSER_ROLLOUT_20261113.md` (+56/-0)
- added: `docs/HHBA_ZERO_PAID_AI_MATCH_ROLLOUT_20261113.md` (+64/-0)

## PR #340 — HOLD_SECURITY：旧独立密码管理后台与监控，需核对当前管理登录
https://github.com/yanm-jun/hhba-talent/pull/340 · 文件数 89

- added: `.github/workflows/admin-unified-finance-safety.yml` (+39/-0)
- added: `.github/workflows/hhba-admin-library-budget.yml` (+69/-0)
- added: `.github/workflows/hhba-admin-operating-cockpit-ci.yml` (+50/-0)
- added: `.github/workflows/hhba-admin-password-console.yml` (+71/-0)
- added: `.github/workflows/hhba-admin-token-monitor.yml` (+21/-0)
- modified: `.github/workflows/hhba-admin-user-growth-ci.yml` (+4/-0)
- modified: `.github/workflows/hhba-cloudflare-resume-matching-p0.yml` (+4/-0)
- added: `.github/workflows/hhba-finance-ai-assistant-ci.yml` (+50/-0)
- modified: `.github/workflows/hhba-github-pages-preview.yml` (+10/-0)
- added: `.github/workflows/hhba-password-admin-ops-ci.yml` (+28/-0)
- modified: `.github/workflows/hhba-six-metrics.yml` (+9/-1)
- added: `apps/admin-preview/admin-console-ui.js` (+45/-0)
- added: `apps/admin-preview/admin-login.css` (+55/-0)
- added: `apps/admin-preview/admin-login.js` (+63/-0)
- added: `apps/admin-preview/cend-console.css` (+77/-0)
- added: `apps/admin-preview/command-center.css` (+69/-0)
- added: `apps/admin-preview/command-center.js` (+366/-0)
- modified: `apps/admin-preview/dashboard.js` (+197/-19)
- modified: `apps/admin-preview/favicon.svg` (+74/-1)
- added: `apps/admin-preview/finance-ai.css` (+33/-0)
- added: `apps/admin-preview/finance-ai.js` (+122/-0)
- added: `apps/admin-preview/finance-report.css` (+36/-0)
- added: `apps/admin-preview/finance-report.js` (+265/-0)
- added: `apps/admin-preview/finance.js` (+183/-0)
- modified: `apps/admin-preview/index.html` (+393/-28)
- added: `apps/admin-preview/library-file-import.js` (+202/-0)
- added: `apps/admin-preview/library-file-ui.js` (+151/-0)
- added: `apps/admin-preview/library.css` (+153/-0)
- added: `apps/admin-preview/library.js` (+257/-0)
- added: `apps/admin-preview/login/index.html` (+14/-0)
- added: `apps/admin-preview/market.js` (+123/-0)
- modified: `apps/admin-preview/server.mjs` (+3/-1)
- added: `apps/admin-preview/setup/index.html` (+16/-0)
- modified: `apps/admin-preview/styles.css` (+203/-90)
- modified: `apps/admin-preview/tests/preview.test.mjs` (+3/-0)
- added: `apps/web/d1/0020_recruitment_library_audit.sql` (+24/-0)
- added: `apps/web/d1/0021_admin_password_console.sql` (+26/-0)
- added: `apps/web/d1/20261126_v4_phase_ops_daily.sql` (+25/-0)
- added: `apps/web/docs/HHBA_AI_FINANCE_OPERATIONS_20261117.md` (+32/-0)
- modified: `apps/web/functions/_lib/admin-access.js` (+14/-2)
- added: `apps/web/functions/_lib/ai-token-usage.js` (+9/-0)
- added: `apps/web/functions/_lib/console-password.js` (+225/-0)
- added: `apps/web/functions/_lib/finance-ai-assistant.js` (+171/-0)
- added: `apps/web/functions/_lib/library-private-snapshot.js` (+5/-0)
- added: `apps/web/functions/_lib/library-snapshot-cache.js` (+108/-0)
- modified: `apps/web/functions/_lib/metric-utils.js` (+1/-1)
- added: `apps/web/functions/_lib/transparency-publish.js` (+32/-0)
- added: `apps/web/functions/_lib/transparency.js` (+158/-0)
- added: `apps/web/functions/_lib/v4-phase-ops-metrics.js` (+60/-0)
- added: `apps/web/functions/_lib/v4-search-speed-read.js` (+26/-0)
- added: `apps/web/functions/_middleware.js` (+62/-0)
- added: `apps/web/functions/admin-preview/api/command-center.js` (+90/-0)
- added: `apps/web/functions/admin-preview/api/finance-ai-cron.js` (+32/-0)
- added: `apps/web/functions/admin-preview/api/finance-ai.js` (+51/-0)
- added: `apps/web/functions/admin-preview/api/finance.js` (+141/-0)
- added: `apps/web/functions/admin-preview/api/financial/[[path]].js` (+129/-0)
- added: `apps/web/functions/admin-preview/api/health.js` (+58/-0)
- added: `apps/web/functions/admin-preview/api/library.js` (+387/-0)
- added: `apps/web/functions/admin-preview/api/public-jobs.js` (+67/-0)
- modified: `apps/web/functions/api/admin/metrics.js` (+4/-1)
- added: `apps/web/functions/api/console-auth/[action].js` (+5/-0)
- added: `apps/web/ops/finance-ai-inference-worker.mjs` (+63/-0)
- added: `apps/web/ops/finance-ai-review-scheduler.mjs` (+21/-0)
- modified: `apps/web/scripts/admin-access-audiences.test.mjs` (+16/-0)
- added: `apps/web/scripts/admin-brand-consistency.test.mjs` (+59/-0)
- added: `apps/web/scripts/admin-cend-console.contract.test.mjs` (+60/-0)
- added: `apps/web/scripts/admin-finance-register.test.mjs` (+153/-0)
- added: `apps/web/scripts/admin-finance-unified-entry.contract.test.mjs` (+49/-0)
- added: `apps/web/scripts/admin-library-excel.test.mjs` (+97/-0)
- added: `apps/web/scripts/admin-library-snapshot-cache.test.mjs` (+89/-0)
- added: `apps/web/scripts/admin-market-authenticity.test.mjs` (+160/-0)
- added: `apps/web/scripts/admin-operating-cockpit.contract.test.mjs` (+204/-0)
- modified: `apps/web/scripts/admin-original-dashboard.contract.test.mjs` (+3/-3)
- added: `apps/web/scripts/admin-password-console.test.mjs` (+144/-0)
- added: `apps/web/scripts/admin-real-diagnostics.test.mjs` (+83/-0)
- added: `apps/web/scripts/admin-recruitment-library.test.mjs` (+215/-0)
- added: `apps/web/scripts/admin-token-monitor.test.mjs` (+25/-0)
- added: `apps/web/scripts/admin-unified-finance.contract.test.mjs` (+66/-0)
- added: `apps/web/scripts/build-private-library-snapshot.py` (+93/-0)
- added: `apps/web/scripts/build-standalone-admin.py` (+107/-0)
- modified: `apps/web/scripts/cloudflare-pages-build.py` (+121/-1)
- added: `apps/web/scripts/finance-ai-assistant.contract.test.mjs` (+203/-0)
- modified: `apps/web/scripts/match-native-web.contract.test.mjs` (+1/-1)
- added: `apps/web/scripts/v4-admin-ops-panel.contract.test.mjs` (+15/-0)
- added: `apps/web/scripts/v4-admin-search-speed.test.mjs` (+36/-0)
- modified: `apps/web/src/components/PrivateResumeVault.tsx` (+2/-2)
- modified: `apps/web/src/components/Shell.tsx` (+1/-1)
- modified: `apps/web/src/pages/CandidateMatchPage.tsx` (+1/-1)
- added: `docs/HHBA_ADMIN_LIBRARY_EXCEL_20261112.md` (+40/-0)

## PR #339 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/339 · 文件数 19

- modified: `.github/workflows/hhba-github-pages-preview.yml` (+10/-0)
- modified: `.github/workflows/hhba-six-metrics.yml` (+9/-1)
- modified: `apps/admin-preview/dashboard.js` (+3/-2)
- modified: `apps/admin-preview/index.html` (+101/-0)
- added: `apps/admin-preview/library-file-import.js` (+202/-0)
- added: `apps/admin-preview/library-file-ui.js` (+151/-0)
- added: `apps/admin-preview/library.css` (+110/-0)
- added: `apps/admin-preview/library.js` (+275/-0)
- modified: `apps/admin-preview/server.mjs` (+2/-0)
- added: `apps/web/d1/0020_recruitment_library_audit.sql` (+24/-0)
- modified: `apps/web/functions/_lib/admin-access.js` (+10/-2)
- added: `apps/web/functions/_lib/library-private-snapshot.js` (+5/-0)
- added: `apps/web/functions/admin-preview/api/library.js` (+326/-0)
- modified: `apps/web/scripts/admin-access-audiences.test.mjs` (+16/-0)
- added: `apps/web/scripts/admin-library-excel.test.mjs` (+97/-0)
- added: `apps/web/scripts/admin-recruitment-library.test.mjs` (+174/-0)
- added: `apps/web/scripts/build-private-library-snapshot.py` (+90/-0)
- modified: `apps/web/scripts/cloudflare-pages-build.py` (+57/-1)
- added: `docs/HHBA_ADMIN_LIBRARY_EXCEL_20261112.md` (+40/-0)

## PR #338 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/338 · 文件数 27

- added: `.github/workflows/hhba-employer-library-gate.yml` (+45/-0)
- modified: `.github/workflows/hhba-github-pages-preview.yml` (+6/-0)
- modified: `apps/admin-preview/dashboard.js` (+3/-2)
- modified: `apps/admin-preview/index.html` (+45/-0)
- added: `apps/admin-preview/library.css` (+40/-0)
- added: `apps/admin-preview/library.js` (+220/-0)
- modified: `apps/admin-preview/server.mjs` (+3/-1)
- added: `apps/web/d1/0020_employer_library.sql` (+19/-0)
- modified: `apps/web/functions/_lib/admin-access.js` (+1/-1)
- modified: `apps/web/functions/_lib/deepseek-search-match.js` (+6/-1)
- added: `apps/web/functions/_lib/employer-library.js` (+193/-0)
- added: `apps/web/functions/admin-preview/api/library.js` (+75/-0)
- modified: `apps/web/functions/api/match-native/[[path]].js` (+9/-2)
- modified: `apps/web/package.json` (+1/-1)
- added: `apps/web/public/data/employer-library.json` (+48995/-0)
- added: `apps/web/scripts/build-employer-library.mjs` (+521/-0)
- modified: `apps/web/scripts/cloudflare-pages-build.py` (+6/-1)
- added: `apps/web/scripts/employer-library.contract.test.mjs` (+368/-0)
- added: `apps/web/src/data/employerLibraryAutomotiveResearch266.json` (+3198/-0)
- added: `apps/web/src/data/employerLibraryCandidateBatches.json` (+4855/-0)
- added: `apps/web/src/data/employerLibraryEducationResearch100.json` (+912/-0)
- added: `apps/web/src/data/employerLibraryPriorAudit150.json` (+1506/-0)
- added: `apps/web/src/data/employerLibraryRecoveredChatNames.json` (+7268/-0)
- added: `apps/web/src/data/employerLibraryRecoveredChatNamesSupplement.json` (+16953/-0)
- added: `apps/web/src/data/employerLibraryRecruitmentBackfill20261112.json` (+126/-0)
- added: `apps/web/src/data/employerLibraryWebFoundPortals.json` (+38/-0)
- added: `docs/HHBA_EMPLOYER_LIBRARY_V1.md` (+98/-0)

## PR #337 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/337 · 文件数 6

- added: `.github/workflows/hhba-energy-employers-201-300.yml` (+43/-0)
- added: `apps/web/d1/0031_energy_employer_candidates_201_300_v1.sql` (+123/-0)
- added: `apps/web/docs/energy-third-batch-201-300.md` (+67/-0)
- added: `apps/web/functions/_lib/energy-employer-candidate-scope-v1.js` (+41/-0)
- added: `apps/web/functions/_lib/energy-employer-candidates-201-300.js` (+808/-0)
- added: `apps/web/scripts/energy-employers-201-300.contract.test.mjs` (+75/-0)

## PR #336 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/336 · 文件数 7

- modified: `apps/web/d1/0029_semiconductor_recruitment_candidates_100_v1.sql` (+1/-1)
- added: `apps/web/d1/0030_semiconductor_recruitment_candidates_101_200_v1.sql` (+103/-0)
- added: `apps/web/docs/semiconductor-hall-200-candidate-links.md` (+11/-0)
- modified: `apps/web/functions/_lib/semiconductor-candidate-scope-v1.js` (+1/-1)
- added: `apps/web/functions/_lib/semiconductor-recruitment-batch-101-200.js` (+103/-0)
- modified: `apps/web/scripts/semiconductor-100-candidates.contract.test.mjs` (+1/-1)
- added: `apps/web/scripts/semiconductor-200-candidates.contract.test.mjs` (+26/-0)

## PR #335 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/335 · 文件数 8

- added: `.github/workflows/hhba-energy-100-candidates.yml` (+52/-0)
- added: `apps/web/d1/0029_energy_recruitment_candidate_links_100_v1.sql` (+127/-0)
- added: `apps/web/d1/0030_energy_recruitment_candidate_links_101_200_v1.sql` (+106/-0)
- added: `apps/web/docs/energy-100-recruitment-candidates.md` (+40/-0)
- added: `apps/web/functions/_lib/energy-candidate-scope-v1.js` (+32/-0)
- added: `apps/web/functions/_lib/energy-recruitment-batch-001-100.js` (+806/-0)
- added: `apps/web/functions/_lib/energy-recruitment-batch-101-200.js` (+806/-0)
- added: `apps/web/scripts/energy-100-candidates.contract.test.mjs` (+100/-0)

## PR #334 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/334 · 文件数 5

- added: `apps/web/d1/0029_semiconductor_recruitment_candidates_100_v1.sql` (+124/-0)
- added: `apps/web/docs/semiconductor-hall-100-candidate-links.md` (+11/-0)
- added: `apps/web/functions/_lib/semiconductor-candidate-scope-v1.js` (+13/-0)
- added: `apps/web/functions/_lib/semiconductor-recruitment-batch-001-100.js` (+103/-0)
- added: `apps/web/scripts/semiconductor-100-candidates.contract.test.mjs` (+26/-0)

## PR #333 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/333 · 文件数 6

- added: `.github/workflows/hhba-automotive-200-candidates.yml` (+45/-0)
- added: `apps/web/d1/0028_automotive_recruitment_candidate_links_200_v1.sql` (+223/-0)
- added: `apps/web/functions/_lib/automotive-candidate-scope-v1.js` (+39/-0)
- added: `apps/web/functions/_lib/automotive-recruitment-batch-001-100.js` (+603/-0)
- added: `apps/web/functions/_lib/automotive-recruitment-batch-101-200.js` (+603/-0)
- added: `apps/web/scripts/automotive-200-candidates.contract.test.mjs` (+60/-0)

## PR #332 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/332 · 文件数 18

- added: `.github/workflows/hhba-career-library-preview.yml` (+53/-0)
- added: `apps/web/d1/0024_major_industry_library_v1.sql` (+398/-0)
- added: `apps/web/d1/0025_major_industry_library_employers_v1.sql` (+269/-0)
- added: `apps/web/d1/0026_major_specific_automotive_paths_v1.sql` (+208/-0)
- added: `apps/web/d1/0027_library_classification_ingest_guard_v1.sql` (+23/-0)
- added: `apps/web/docs/career-library-v1-implementation.md` (+53/-0)
- modified: `apps/web/functions/_lib/deepseek-reviewed-scope-v1.js` (+30/-3)
- added: `apps/web/functions/_lib/hhba-career-library-v1.js` (+107/-0)
- added: `apps/web/functions/_lib/hhba-library-classification-v1.js` (+106/-0)
- added: `apps/web/functions/api/career-library/[[path]].js` (+27/-0)
- added: `apps/web/scripts/career-library-v1.contract.test.mjs` (+174/-0)
- modified: `apps/web/scripts/deepseek-reviewed-b04-b05.contract.test.mjs` (+4/-3)
- modified: `apps/web/scripts/deepseek-reviewed-b06.contract.test.mjs` (+5/-1)
- added: `apps/web/src/data/hhbaLibraryCompanyMapV1.json` (+2929/-0)
- modified: `apps/web/src/main.tsx` (+2/-1)
- added: `apps/web/src/pages/AutomotiveLibraryPage.tsx` (+122/-0)
- modified: `apps/web/src/router.tsx` (+1/-1)
- added: `apps/web/src/styles/career-library-preview.css` (+34/-0)

## PR #331 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/331 · 文件数 3

- modified: `.github/workflows/hhba-s4-deepseek-official-first.yml` (+2/-1)
- modified: `apps/web/functions/_lib/deepseek-reviewed-scope-v1.js` (+27/-8)
- added: `apps/web/scripts/deepseek-reviewed-b06.contract.test.mjs` (+154/-0)

## PR #330 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/330 · 文件数 3

- modified: `.github/workflows/hhba-s4-deepseek-official-first.yml` (+2/-1)
- modified: `apps/web/functions/_lib/deepseek-reviewed-scope-v1.js` (+62/-15)
- added: `apps/web/scripts/deepseek-reviewed-b04-b05.contract.test.mjs` (+117/-0)

## PR #329 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/329 · 文件数 5

- modified: `apps/web/functions/_lib/deepseek-reviewed-scope-v1.js` (+20/-3)
- modified: `apps/web/functions/_lib/dual-classification-v1.js` (+2/-0)
- modified: `apps/web/functions/_lib/match-employer-source.js` (+6/-0)
- modified: `apps/web/scripts/deepseek-whitelist-first-v1.contract.test.mjs` (+25/-0)
- modified: `apps/web/scripts/dual-classification-v1.contract.test.mjs` (+7/-0)

## PR #328 — KEEP_PUBLIC_SOURCES：可能包含公司官网招聘来源候选，重新实测/去重后才可入公共资产库；旧 DeepSeek/企业分类工作台不得直接合并
https://github.com/yanm-jun/hhba-talent/pull/328 · 文件数 7

- added: `.github/workflows/hhba-s4-deepseek-official-first.yml` (+24/-0)
- added: `apps/web/d1/0023_deepseek_official_whitelist_v1.sql` (+24/-0)
- added: `apps/web/functions/_lib/deepseek-reviewed-scope-v1.js` (+181/-0)
- modified: `apps/web/functions/_lib/deepseek-search-match.js` (+91/-11)
- modified: `apps/web/functions/api/match-native/[[path]].js` (+7/-2)
- added: `apps/web/scripts/deepseek-whitelist-first-v1.contract.test.mjs` (+201/-0)
- added: `docs/HHBA_S4_DEEPSEEK_WHITELIST_FIRST_20261111.md` (+92/-0)
