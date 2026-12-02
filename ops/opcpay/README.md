# HHBA 一人付集成说明（安全隔离开发）

- 商户须先在 https://ai6666.com/opcpay/ 配置项目、支付宝套餐、申请 API Key。
- npm SDK v0.3.5 原版只适合 Node 18+，顶层依赖 node:fs / node:url。Pages Functions 属于 Cloudflare Workers，线上使用相同文档契约的服务端 fetch 适配层，不把 SDK 或密钥打包到浏览器。
- 在受保护 Node 环境执行 `cd ops/opcpay && npm install opcpay && npm run check`，只读查询实际 `/capabilities`、`/product`。不要在命令行写出 API Key 明文。
- 线上必须在 Cloudflare Pages 的 Production Secret 中配置 `opcpay_api_key`；保留已有 `HHBA_MATCH_LIMIT_PEPPER` 不变以保持匿名用户标识稳定。
- 在实际 `HHBA_PNVS_AUTH_DB` 上执行 `apps/web/d1/20261202_opcpay_entitlements.sql`；不要跑错到其他 D1 绑定。
- 商户套餐须实际有 CNY 19.90、QUANTITY / COUNT / quota_amount=1 的 SKU；未匹配时禁用真实收款，不能使用示例 SKU。
- 后端保持不可重复的购买订单和匹配任务 ID，只有核销 `SUCCEEDED confirmed=true` 才放行 V4；3次简历优化按不同目标岗位计数，同一岗位继续编辑不重复占用。
- API：GET `/api/opcpay/state`，POST `/api/opcpay/purchase`、`/api/opcpay/transaction`。登录态在服务端校验，前端不能指定 user ID、价格或核销量。
- `transactionQuery` 返回最近已验签支付观察值，不是强制同步查单；`UNKNOWN` 不代表未付；付款之后仍须查 `access` 和 `consume` 才能开始服务。
- V5 独立启动入口在收费模式下暂时拒绝，防止绕过 V4 支付；待实施相同业务 ID 后才恢复。
- 部署前要执行模拟测试（错误身份、重复请求、响应丢失、并发、重启、失败交付及额度不足），**最后** 才设置 `HHBA_OPCPAY_ENABLED=1`。未开启时现有免费业务不变。

## 兼容正在运行的旧任务
开启付费开关时，应同时设置服务端环境变量 `HHBA_OPCPAY_ACTIVATION_AT_MS` 为实际生效的 Unix 毫秒时间。仅允许已由服务端在切换前登记的原 V4 任务继续执行；新的任务仍需核销。不要设置未来时间或接受浏览器传入的切换时刻。

## Cloudflare Workers 跳转安全兼容修复（2026-12-02）
当前 Pages Functions `compatibility_date=2026-11-01`，根据 Cloudflare 官方文档，此日期下直接 `fetch({redirect:'error'})` 会在发请求前抛 `TypeError`；该模式默认在 `2026-12-22` 才开放。线上使用 `redirect:'manual'`，并显式拒绝 3xx。这样不会自动转发包含 API Key 的请求。Node 18+ 原版 SDK 的 `redirect:'error'` 仍可在独立 Node 环境使用。
