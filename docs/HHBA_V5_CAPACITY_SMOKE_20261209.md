# HHBA V5 isolated capacity smoke

This is a synthetic test of the V5 global admission coordinator only. The current candidate backend is a preview-only SQLite-backed Durable Object; production remains on its existing D1 path until the DO design passes staging acceptance.

- Preview Pages branch: \`chore/hhba-capacity-smoke-20261208\`.
- Preview Pages Function uses the private `HHBA_V5_MATCH_BACKGROUND` service binding to `hhba-match-background-preview`. The Worker owns the SQLite-backed `V5AdmissionCoordinator` Durable Object.
- The DO persists only the four active lease records when permits are acquired, renewed, released, or expired. Rejected claims are answered from in-memory state; the pressure-test path does not query or write D1.
- Each synthetic claim calls the private preview service-binding route `/v5/admission` and uses a 120-second lease. The smoke route does not call the production D1 helper.
- The expected result per stage is exactly four admitted synthetic leases; all other requests receive an explicit \`CAPACITY\` outcome with HTTP 200.
- Each stage has a unique run ID.
- After the preview route first becomes reachable, the harness waits 30 seconds and requires three consecutive clean preflight checks before sending load. A transient Pages 404 stops the run; it is never counted as a capacity rejection. Cleanup releases only the exact `capacity-test:<run-id>:` lease prefix and verifies that 0 DO permits remain occupied.
- The route is hidden unless both the exact preview branch and a Pages preview hostname match. It requires the preview service binding and `HHBA_V5_ADMISSION_ENABLED=1`.
- No D1, task rows, user accounts, resumes, R2 objects, payment, credits, AI provider, background Workflow, or production database are accessed by the pressure-test route.
- 300/500/600/750/1000 VU stages each require their matching explicit confirmation flag. Any non-200 response, invalid outcome, cleanup mismatch, or P95 above 5 seconds stops later stages and fails the workflow.

## Observed run — 2026-12-09

- Final run: https://github.com/yanm-jun/hhba-talent/actions/runs/48262299891
- Preview target: `https://0f0d5579.hhba-talent.pages.dev`.
- 300 virtual users for 15 seconds: 4,501 requests, 300.1 requests/second, 0 failures, and 100% HTTP 200.
- Admission outcomes: 4 admitted, 4,497 correctly rejected at capacity; no over-admission.
- Latency: P50 480.4 ms, P95 739.9 ms, P99 1,061.5 ms.
- Cleanup: 4 leases released, 0 occupied permits remaining. The D1 staging admission table was not touched; the temporary telemetry table was removed.
- A 3-second diagnostic run also passed: 901 requests at 300.3 requests/second, 0 failures.
- An earlier over-instrumented attempt added a second D1 write per request for test telemetry and produced 503s. That telemetry write was removed; the final test exercises the same single admission UPDATE used by the production helper.

Important limitation: this verifies only the preview DO admission coordinator and its private Pages-to-Worker service-binding path, not the full paid V5 research pipeline, R2 checkpoint encryption, provider throughput, or Workflow throughput. Preview V5 paid execution remains disabled (`HHBA_V5_ENABLED=0`) and the storage secret is not configured. Production still uses its existing D1 admission path.


## D1 baseline findings — 2026-12-09

- The D1-backed baseline sustained 300 VU for 15 seconds: 4,501 requests, 300.1 requests/second, 0 failures, 4 permits granted, and 4,497 capacity rejections.
- At 500 VU for 15 seconds, the same D1 write path returned 621 HTTP 503 responses (8.28%). The D1 error was `D1 DB is overloaded. Too many resources consumed within a 10 second window`.
- D1 Insights recorded 6,879 executions of the admission UPDATE in the measurement window, averaging 0.0795 ms SQL duration and 5 rows read per execution. The query plan uses the `slot_id` integer primary key; this is not a full-table scan.
- The D1 limits documentation states that each database is single-threaded and processes queries one at a time; once its queue fills, it returns overloaded errors. It recommends query optimization, spreading requests, or sharding.

## Durable Object candidate — 600 VU staging verification passed; 1000 VU latency gate reached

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


## DO sustained-load results — 2026-12-09

- 600 VU for 15 seconds: https://github.com/yanm-jun/hhba-talent/actions/runs/48271476015 — 9,005 requests, 600.3 requests/second, 0 HTTP failures, 4 admitted, 9,001 capacity rejections, P95 830.4 ms, P99 897.4 ms. Cleanup released all four permits.
- 750 VU for 10 seconds: 6,343 requests, 634.3 requests/second, 0 failures, P95 2,365.2 ms, P99 3,213.6 ms. It passes the 5-second hard gate but has an undesirable latency tail.
- 1000 VU for 8 seconds: https://github.com/yanm-jun/hhba-talent/actions/runs/48270670304 — 3,988 requests, 498.5 requests/second, 0 HTTP failures, 4 admitted, 3,984 capacity rejections, P95 5,302.3 ms, P99 5,580.7 ms. The request/error and lease invariants held, but latency acceptance failed.
- The 1000-VU run initially appeared green because the harness stopped later stages on P95 but did not include P95 in its final process exit code. The harness now exports `isStageAccepted`, fails any stage above 5,000 ms P95, and has unit coverage for the exact boundary.
- During the 600-VU run, sampled Durable Object telemetry showed 862 spans, mean CPU 0.022 ms, and P95 wall time 2 ms. D1 Insights returned no admission queries in the test window. This points away from DO CPU/storage as the source of the 1000-VU end-to-end latency tail; Pages/edge/network and the GitHub load generator still need separate instrumentation.
- The current validated envelope is 600 virtual users / approximately 600 admission requests per second for 15 seconds, with P95 below one second in this run. This is not a claim that the entire HHBA paid-research pipeline can process 600 new jobs per second.
- Production remains unchanged: no production Worker, Pages binding, D1 schema, payment path, or V5 business flag was switched.
