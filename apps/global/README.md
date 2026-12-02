# HHBA Global development foundation

Target domain: hhba.com.cn. All user-facing copy is English. This independent Pages app is a development preview, not a complete V5 service. Build output: public; Functions root: functions. Copy the existing original brand SVG from apps/web/public/images/hhba-logo.svg into public/images during setup. No production cutover until full end-to-end acceptance.

Use an independent Pages project and bind GLOBAL_JOB_ASSETS to hhba-global-job-assets only. Apply migrations/0001_global_assets.sql once. Never bind a domestic database or fall back to domestic APIs. No customer data or resume text in the public asset library. Public job browsing requires verified employer and official verified active JD; AI reference JDs must remain explicitly unverified. The initial library is empty.

Remaining gates: V5 research and ingestion integration with country routing; English authentication, account and workspace; secure resume upload and export; local hiring and scoring rules; English privacy, terms and refund policies; Creem approval, webhook verification, USD credit ledger, end-to-end tests; separate production deployment and domain cutover. Do not enable charging before these gates pass.
