# HHBA V5 isolated capacity smoke

This is a synthetic test of the V5 global admission coordinator only. The current candidate backend is a preview-only SQLite-backed Durable Object; production remains on its existing D1 path until the DO design passes staging acceptance.

- Preview Pages branch: \`chore/hhba-capacity-smoke-20261208\`.
- Preview D1 binding: \`HHBA_PNVS_AUTH_DB\` -> \`hhba-pnvs-auth-staging-20261103\`.
- Only the existing 64-row `hhba_v5_admission_slots` table is touched; no per-request telemetry write is added.
- Each request calls the production `v5AdmissionAcquire` helper with a test-only active limit of 4 and a 120-second test lease. The request performs the same single admission UPDATE as the production helper.
- The expected result per stage is exactly four admitted synthetic leases; all other requests receive an explicit \`CAPACITY\` outcome with HTTP 200.
- Each stage has a unique run ID.
- After the preview route first becomes reachable, the harness waits 30 seconds and requires three consecutive clean preflight checks before sending load. A transient Pages 404 stops the run; it is never counted as a capacity rejection. Cleanup releases only `capacity-test:<run-id>:%` leases and verifies that all 64 slots are free.
- The route is hidden unless both the exact preview branch and a Pages preview hostname match. It requires the preview D1 binding and \`HHBA_V5_ADMISSION_ENABLED=1\`.
- No D1, task rows, user accounts, resumes, R2 objects, payment, credits, AI provider, background Workflow, or production database are accessed by the pressure-test route.
- 300 VU requires the explicit \`--confirm-300\` guard. Any non-200 response, invalid outcome, cleanup mismatch, or P95 above 5 seconds stops later stages.

## Observed run — 2026-12-09

- Final run: https://github.com/yanm-jun/hhba-talent/actions/runs/48262299891
- Preview target: `https://0f0d5579.hhba-talent.pages.dev`.
- 300 virtual users for 15 seconds: 4,501 requests, 300.1 requests/second, 0 failures, and 100% HTTP 200.
- Admission outcomes: 4 admitted, 4,497 correctly rejected at capacity; no over-admission.
- Latency: P50 480.4 ms, P95 739.9 ms, P99 1,061.5 ms.
- Cleanup: 4 leases released, 0 occupied slots remaining. Staging still has all 64 admission slots; the temporary telemetry table was removed.
- A 3-second diagnostic run also passed: 901 requests at 300.3 requests/second, 0 failures.
- An earlier over-instrumented attempt added a second D1 write per request for test telemetry and produced 503s. That telemetry write was removed; the final test exercises the same single admission UPDATE used by the production helper.

Important limitation: this verifies D1 admission contention and rejection behavior, not the full paid V5 research pipeline, R2 checkpoint encryption, provider throughput, or Workflow throughput. Preview V5 paid execution remains disabled (\`HHBA_V5_ENABLED=0\`) and the storage secret is not configured. A preview background service binding exists, but this harness never calls it.


## D1 baseline findings — 2026-12-09

- The D1-backed baseline sustained 300 VU for 15 seconds: 4,501 requests, 300.1 requests/second, 0 failures, 4 permits granted, and 4,497 capacity rejections.
- At 500 VU for 15 seconds, the same D1 write path returned 621 HTTP 503 responses (8.28%). The D1 error was `D1 DB is overloaded. Too many resources consumed within a 10 second window`.
- D1 Insights recorded 6,879 executions of the admission UPDATE in the measurement window, averaging 0.0795 ms SQL duration and 5 rows read per execution. The query plan uses the `slot_id` integer primary key; this is not a full-table scan.
- The D1 limits documentation states that each database is single-threaded and processes queries one at a time; once its queue fills, it returns overloaded errors. It recommends query optimization, spreading requests, or sharding.

## Durable Object candidate — 500 VU staging verification passed

- The preview background Worker now exports a SQLite-backed `V5AdmissionCoordinator` class and routes the private `/v5/admission` service-binding path to one named object.
- The coordinator has a fast in-memory rejection path: when all four permits are occupied, a capacity rejection does not perform a durable write.
- Idempotent claims return the same slot for the same task/lease, preventing a retry from acquiring a second permit.
- First live DO preview run: https://github.com/yanm-jun/hhba-talent/actions/runs/48268447118 against `https://912b27a9.hhba-talent.pages.dev`.
- 500 virtual users for 15 seconds: 7,501 requests, 500.1 requests/second, 0 failures, and 100% HTTP 200.
- Admission outcomes: 4 admitted, 7,497 capacity rejections; no over-admission.
- Latency: P50 193.5 ms, P95 772.9 ms, P99 822.7 ms.
- Cleanup: 4 permits released, 0 occupied permits remaining. The preview D1 admission table remained untouched.
- The 500-VU DO test passes the current staging gate. It is not yet production acceptance; higher-load and end-to-end V5 start/renew/release integration remain to be tested.
- 750 VU for 10 seconds: 6,343 requests, 634.3 requests/second, 0 failures, 4 admitted, 6,339 capacity rejections, and cleanup to 0 occupied.
- 750-VU latency: P50 146 ms, P95 2,365.2 ms, P99 3,213.6 ms. This passes the hard 5-second P95 guard but shows a noticeable long tail; do not treat 750 VU as a comfortable operating target yet.
- Sampled DO telemetry during the 750-VU run recorded 640 DO invocations, mean handler duration 0.023 ms, mean CPU 0.0156 ms, and P95 wall time 1 ms. D1 Insights recorded no admission queries during the DO load window. The coordinator itself is not showing CPU or storage pressure in the sampled spans; the remaining tail needs to be separated across Pages, edge/network, and the load generator.
- This remains a preview-only change. Production's D1 admission path and V5 business flags are unchanged.
