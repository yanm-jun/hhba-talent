# 批次 4A：网申插件、海外内容和旧邮箱登录

> GitHub 实际 changed files 文件列表；不合并未经权限验收的浏览器扩展、网申或旧双端登录。

## #274 — HOLD_SECURITY：Chrome/Edge 自动网申及私人简历配对，须独立确认授权、撤销与安全边界
https://github.com/yanm-jun/hhba-talent/pull/274 · 30 个变更文件

- modified: `.github/workflows/hhba-apply-credits-product.yml` (+35/-1)
- modified: `apps/browser-extension/README.md` (+8/-1)
- modified: `apps/browser-extension/account.mjs` (+1/-1)
- modified: `apps/browser-extension/popup.html` (+6/-0)
- modified: `apps/browser-extension/popup.js` (+40/-0)
- modified: `apps/browser-extension/tests/account.contract.test.mjs` (+45/-0)
- added: `apps/web/d1/0014_apply_profile_sync.sql` (+15/-0)
- added: `apps/web/functions/_lib/apply-profile-sync.js` (+111/-0)
- modified: `apps/web/functions/api/apply/[[path]].js` (+33/-1)
- modified: `apps/web/package-lock.json` (+279/-1)
- modified: `apps/web/package.json` (+2/-1)
- added: `apps/web/public/apply-extension-privacy.html` (+44/-0)
- added: `apps/web/scripts/apply-docx-local.contract.test.mjs` (+61/-0)
- added: `apps/web/scripts/apply-pdf-local.contract.test.mjs` (+131/-0)
- added: `apps/web/scripts/apply-profile-sync.contract.test.mjs` (+116/-0)
- modified: `apps/web/scripts/apply_credits_schema_test.py` (+19/-0)
- modified: `apps/web/scripts/candidate-apply-assistant-workbench.contract.test.mjs` (+19/-0)
- added: `apps/web/scripts/pdf-browser-e2e.py` (+94/-0)
- modified: `apps/web/src/components/ApplyAssistantProduct.tsx` (+44/-1)
- added: `apps/web/src/components/ApplyResumeSync.tsx` (+132/-0)
- modified: `apps/web/src/services/applyCredits.ts` (+18/-1)
- added: `apps/web/src/services/docxProfile.d.mts` (+6/-0)
- added: `apps/web/src/services/docxProfile.mjs` (+153/-0)
- added: `apps/web/src/services/pdfProfile.d.mts` (+10/-0)
- added: `apps/web/src/services/pdfProfile.mjs` (+122/-0)
- modified: `apps/web/src/services/privateResumes.ts` (+14/-0)
- modified: `apps/web/src/styles/apply-assistant-product.css` (+18/-0)
- added: `apps/web/src/styles/apply-resume-sync.css` (+22/-0)
- added: `docs/APPLY_EXTENSION_P0_RESUME_SYNC_OPERATIONS_20261107.md` (+58/-0)
- added: `docs/APPLY_EXTENSION_P0_STORE_ONBOARDING_20261107.md` (+36/-0)

## #273 — HOLD_SECURITY：Chrome/Edge 自动网申及私人简历配对，须独立确认授权、撤销与安全边界
https://github.com/yanm-jun/hhba-talent/pull/273 · 24 个变更文件

- modified: `.github/workflows/hhba-apply-credits-product.yml` (+22/-1)
- modified: `apps/browser-extension/README.md` (+7/-0)
- modified: `apps/browser-extension/account.mjs` (+1/-1)
- modified: `apps/browser-extension/popup.html` (+6/-0)
- modified: `apps/browser-extension/popup.js` (+40/-0)
- modified: `apps/browser-extension/tests/account.contract.test.mjs` (+45/-0)
- added: `apps/web/d1/0014_apply_profile_sync.sql` (+15/-0)
- added: `apps/web/functions/_lib/apply-profile-sync.js` (+111/-0)
- modified: `apps/web/functions/api/apply/[[path]].js` (+33/-1)
- added: `apps/web/public/apply-extension-privacy.html` (+44/-0)
- added: `apps/web/scripts/apply-docx-local.contract.test.mjs` (+61/-0)
- added: `apps/web/scripts/apply-profile-sync.contract.test.mjs` (+116/-0)
- modified: `apps/web/scripts/apply_credits_schema_test.py` (+19/-0)
- modified: `apps/web/scripts/candidate-apply-assistant-workbench.contract.test.mjs` (+19/-0)
- modified: `apps/web/src/components/ApplyAssistantProduct.tsx` (+44/-1)
- added: `apps/web/src/components/ApplyResumeSync.tsx` (+121/-0)
- modified: `apps/web/src/services/applyCredits.ts` (+18/-1)
- added: `apps/web/src/services/docxProfile.d.mts` (+6/-0)
- added: `apps/web/src/services/docxProfile.mjs` (+153/-0)
- modified: `apps/web/src/services/privateResumes.ts` (+14/-0)
- modified: `apps/web/src/styles/apply-assistant-product.css` (+18/-0)
- added: `apps/web/src/styles/apply-resume-sync.css` (+22/-0)
- added: `docs/APPLY_EXTENSION_P0_RESUME_SYNC_OPERATIONS_20261107.md` (+58/-0)
- added: `docs/APPLY_EXTENSION_P0_STORE_ONBOARDING_20261107.md` (+36/-0)

## #272 — HOLD_SECURITY：Chrome/Edge 自动网申及私人简历配对，须独立确认授权、撤销与安全边界
https://github.com/yanm-jun/hhba-talent/pull/272 · 9 个变更文件

- modified: `.github/workflows/hhba-apply-credits-product.yml` (+12/-0)
- modified: `apps/browser-extension/popup.html` (+3/-0)
- modified: `apps/browser-extension/popup.js` (+10/-0)
- modified: `apps/browser-extension/tests/account.contract.test.mjs` (+20/-0)
- added: `apps/web/public/apply-extension-privacy.html` (+41/-0)
- modified: `apps/web/scripts/candidate-apply-assistant-workbench.contract.test.mjs` (+19/-0)
- modified: `apps/web/src/components/ApplyAssistantProduct.tsx` (+42/-1)
- modified: `apps/web/src/styles/apply-assistant-product.css` (+18/-0)
- added: `docs/APPLY_EXTENSION_P0_STORE_ONBOARDING_20261107.md` (+36/-0)

## #271 — HOLD_SECURITY：Chrome/Edge 自动网申及私人简历配对，须独立确认授权、撤销与安全边界
https://github.com/yanm-jun/hhba-talent/pull/271 · 19 个变更文件

- modified: `.github/workflows/hhba-apply-credits-product.yml` (+8/-2)
- modified: `apps/browser-extension/README.md` (+6/-0)
- modified: `apps/browser-extension/popup.css` (+5/-0)
- modified: `apps/browser-extension/popup.html` (+7/-1)
- modified: `apps/browser-extension/popup.js` (+1/-1)
- modified: `apps/browser-extension/tests/ai-map.contract.test.mjs` (+10/-0)
- added: `apps/browser-extension/tests/resume-gr-synthetic.contract.test.mjs` (+88/-0)
- added: `apps/browser-extension/tests/resume-gr-synthetic.json` (+19/-0)
- added: `apps/web/d1/0013_apply_ai_usage_audit.sql` (+13/-0)
- added: `apps/web/functions/_lib/apply-ai-runtime.js` (+121/-0)
- added: `apps/web/functions/_lib/apply-ai-usage.js` (+47/-0)
- modified: `apps/web/functions/api/apply/[[path]].js` (+22/-11)
- modified: `apps/web/public/downloads/hhba-apply-assistant-v0.5.zip` (+0/-0)
- added: `apps/web/scripts/apply-ai-v06.contract.test.mjs` (+156/-0)
- modified: `apps/web/scripts/apply_credits_schema_test.py` (+29/-0)
- modified: `apps/web/src/components/ApplyAssistantProduct.tsx` (+10/-1)
- modified: `apps/web/src/services/applyCredits.ts` (+5/-0)
- added: `docs/APPLY_AI_V06_OPERATIONS_20261107.md` (+50/-0)
- modified: `docs/APPLY_CREDITS_PHASE1_20261106.md` (+41/-0)

## #260 — REVIEW_CONTENT：签证政策/海外方案资料有时效性，须重新核验
https://github.com/yanm-jun/hhba-talent/pull/260 · 9 个变更文件

- added: `apps/web/scripts/overseas-uk.contract.test.mjs` (+106/-0)
- modified: `apps/web/scripts/overseas-united-kingdom.contract.test.mjs` (+4/-35)
- modified: `apps/web/src/data/overseasGlossary.ts` (+13/-1)
- added: `apps/web/src/data/overseasUK.ts` (+553/-0)
- added: `apps/web/src/data/overseasUKGuides.ts` (+75/-0)
- added: `apps/web/src/pages/UKDevelopmentPage.tsx` (+89/-0)
- modified: `apps/web/src/pages/UnitedKingdomDevelopmentPage.tsx` (+5/-74)
- added: `apps/web/src/styles/overseas-uk.css` (+17/-0)
- added: `docs/STUDY_ABROAD_UK_V2_20261106.md` (+71/-0)

## #257 — HOLD_SECURITY：Chrome/Edge 自动网申及私人简历配对，须独立确认授权、撤销与安全边界
https://github.com/yanm-jun/hhba-talent/pull/257 · 11 个变更文件

- added: `.github/workflows/hhba-browser-extension-isolated-ci.yml` (+52/-0)
- added: `apps/browser-extension/README.md` (+57/-0)
- added: `apps/browser-extension/content.js` (+148/-0)
- added: `apps/browser-extension/core.mjs` (+106/-0)
- added: `apps/browser-extension/manifest.json` (+19/-0)
- added: `apps/browser-extension/popup.css` (+20/-0)
- added: `apps/browser-extension/popup.html` (+11/-0)
- added: `apps/browser-extension/popup.js` (+131/-0)
- added: `apps/browser-extension/tests/browser_e2e.py` (+78/-0)
- added: `apps/browser-extension/tests/core.test.mjs` (+49/-0)
- added: `apps/browser-extension/tests/form-domestic.html` (+23/-0)

## #186 — HOLD_AUTH：旧邮箱双端登录，不可覆盖目前统一 C 端验证
https://github.com/yanm-jun/hhba-talent/pull/186 · 16 个变更文件

- added: `.github/workflows/hhba-email-auth-phase1.yml` (+73/-0)
- added: `apps/web/d1/0001_dual_role_auth.sql` (+17/-0)
- added: `apps/web/d1/0002_email_verification.sql` (+12/-0)
- added: `apps/web/functions/_lib/auth.js` (+225/-0)
- added: `apps/web/functions/_lib/mail.js` (+32/-0)
- added: `apps/web/functions/api/v1/[[path]].js` (+3/-0)
- added: `apps/web/scripts/auth-api.contract.test.mjs` (+54/-0)
- added: `apps/web/scripts/auth-phase1-safety.contract.test.mjs` (+46/-0)
- added: `apps/web/scripts/auth-preview-live.e2e.mjs` (+42/-0)
- added: `apps/web/scripts/real-email-auth.contract.test.mjs` (+65/-0)
- modified: `apps/web/src/main.tsx` (+6/-3)
- modified: `apps/web/src/pages/AuthPage.tsx` (+241/-14)
- modified: `apps/web/src/pages/PhoneAuthPage.tsx` (+4/-4)
- modified: `apps/web/src/services/api.ts` (+13/-3)
- modified: `apps/web/src/styles/role-auth.css` (+9/-0)
- added: `docs/HHBA_EMAIL_AUTH_PHASE1_20261102.md` (+34/-0)

## #184 — HOLD_AUTH：旧邮箱双端登录，不可覆盖目前统一 C 端验证
https://github.com/yanm-jun/hhba-talent/pull/184 · 12 个变更文件

- added: `.github/workflows/hhba-email-join-preflight.yml` (+55/-0)
- added: `apps/web/d1/0002_email_verification_and_join.sql` (+39/-0)
- modified: `apps/web/functions/_lib/auth.js` (+95/-6)
- added: `apps/web/functions/_lib/mail.js` (+32/-0)
- added: `apps/web/functions/api/v1/join/applications.js` (+61/-0)
- modified: `apps/web/scripts/auth-api.contract.test.mjs` (+2/-2)
- added: `apps/web/scripts/email-join.contract.test.mjs` (+62/-0)
- added: `apps/web/scripts/real-email-auth.contract.test.mjs` (+65/-0)
- modified: `apps/web/src/pages/AuthPage.tsx` (+64/-7)
- modified: `apps/web/src/pages/JoinUsPage.tsx` (+55/-11)
- modified: `apps/web/src/services/api.ts` (+6/-2)
- added: `docs/HHBA_REAL_EMAIL_JOIN_DELIVERY_20261101.md` (+43/-0)
