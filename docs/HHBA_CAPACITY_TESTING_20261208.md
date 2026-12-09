# HHBA capacity preview smoke test

## Safety boundary

This harness is deliberately limited to the dedicated branch:

- Branch: chore/hhba-capacity-smoke-20261208
- Runtime gate: CF_PAGES_BRANCH must equal that exact branch.
- Host gate: only the branch alias or an eight-character deployment URL under hhba-talent.pages.dev is accepted.
- Production hosts, the canonical hhba-talent.pages.dev host, arbitrary Pages projects, HTTP, query strings, and custom paths are rejected.
- The preflight endpoint returns 404 outside the dedicated preview branch.

The preview public-JD/metrics D1 database has read replication enabled in `auto` mode. The domestic employer hint lookup now uses `withSession('first-unconstrained')` when available; this is safe because it produces only discovery queries and every result still passes live Search and independent JD verification. The candidate/auth D1 databases remain unchanged. The test sends GET requests only to:

1. / — static Pages asset delivery.
2. /api/public/homepage — public, read-only homepage configuration.
3. /api/metrics/public — public aggregate recruitment snapshot backed by static Pages assets.
4. /api/_ops/capacity-db-test — one read-only COUNT query against the preview-only PNVS staging D1 binding; it returns only the slot count and query duration.
5. /api/_ops/capacity-jd-read — a bounded public employer-index query using D1 Sessions API; it returns row count, SQL duration, served region, and whether the primary handled the query.

It does not call login, payment, credit, matching, resume, admin, or AI endpoints. It does not create users, tasks, orders, reports, or database writes.

## Run locally

Use Node.js 22 or newer. The preview is protected by Cloudflare Access. Configure a preview-only Access Service Token in the local environment or GitHub Actions secrets:

- CF_ACCESS_CLIENT_ID
- CF_ACCESS_CLIENT_SECRET

Create a dedicated **Service Auth** policy for the token on the existing Pages Access application. In the policy editor, set Action to **Service Auth**, Include to **Service Token**, and select only this token. Keep the existing human **Allow Members** policy unchanged; do not add the service token to that human Allow policy. The equivalent API policy uses decision `non_identity` and include rule `service_token.token_id`.

Create the token in Cloudflare Zero Trust → Access controls → Service credentials → Service Tokens. Use a short-lived expiry (30 days is sufficient for this test). Copy its Client ID and Client Secret directly into GitHub → repository Settings → Secrets and variables → Actions, using the exact names above. Do not paste either value into chat, a PR, source control, or workflow inputs. Revoke the token after the capacity test is complete.

    CF_ACCESS_CLIENT_ID='...' \
    CF_ACCESS_CLIENT_SECRET='...' \
    node apps/web/scripts/hhba-capacity-smoke.mjs \
      --url 'https://<preview-hash>.hhba-talent.pages.dev' \
      --stages '10,50,100' \
      --duration 5

The default plan is 10, 50, and 100 virtual users for five seconds each. It schedules at most one request per virtual user per second and stops higher stages after any request failure, HTTP 429/5xx, or P95 latency above five seconds.

The 300-user stage is opt-in and requires both selecting it and passing --confirm-300:

    node apps/web/scripts/hhba-capacity-smoke.mjs \
      --url 'https://<preview-hash>.hhba-talent.pages.dev' \
      --stages '10,50,100,300' \
      --duration 5 \
      --confirm-300

A hard ceiling of 10,000 planned requests applies. Each stage reports request count, success/failure rate, P50/P95/P99 latency, response bytes, HTTP status counts, Cloudflare cache status, and route-level results.

## GitHub Actions

The HHBA capacity preview smoke workflow runs safety unit tests on pull requests. After the workflow is merged, it can be run manually from Actions. The live test requires the preview URL and the two Access service-token secrets above.

## Interpretation

This is a controlled preview test, not a claim that HHBA supports one million requests per second. It measures static delivery, two public read-only Functions routes, one preview-only PNVS D1 read route, and one preview public-JD D1 Sessions API route. It does not measure paid V5 research throughput, OpenAI quotas, payment callbacks, database write contention, or production capacity. Those require separate isolated tests and explicit staging fixtures.

The V5 execution and pending-task admission limits must remain unchanged until workload measurements justify a change.
