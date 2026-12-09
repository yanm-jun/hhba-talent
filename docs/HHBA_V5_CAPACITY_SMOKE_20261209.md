# HHBA V5 isolated capacity smoke

This is a synthetic test of the V5 global D1 admission-slot write path only.

- Preview Pages branch: \`chore/hhba-capacity-smoke-20261208\`.
- Preview D1 binding: \`HHBA_PNVS_AUTH_DB\` -> \`hhba-pnvs-auth-staging-20261103\`.
- Only the existing 64-row \`hhba_v5_admission_slots\` table and a dedicated \`hhba_capacity_v5_smoke_events\` telemetry table are touched.
- Each request calls the production \`v5AdmissionAcquire\` helper with a test-only active limit of 2 and a 120-second test lease.
- The expected result per stage is exactly two admitted synthetic leases; all other requests receive an explicit \`CAPACITY\` outcome with HTTP 200.
- Each stage has a unique run ID. Cleanup releases only \`capacity-test:<run-id>:%\` leases and deletes only that run's telemetry rows.
- The route is hidden unless both the exact preview branch and a Pages preview hostname match. It requires the preview D1 binding and \`HHBA_V5_ADMISSION_ENABLED=1\`.
- No task rows, user accounts, resumes, R2 objects, payment, credits, AI provider, background Workflow, or production database are accessed.
- 300 VU requires the explicit \`--confirm-300\` guard. Any non-200 response, invalid outcome, cleanup mismatch, or P95 above 5 seconds stops later stages.

Important limitation: this verifies D1 admission contention and rejection behavior, not the full paid V5 research pipeline, R2 checkpoint encryption, provider throughput, or Workflow throughput. Preview does not currently have \`HHBA_V5_ENABLED\`, \`HHBA_V5_STORAGE_SECRET\`, or a preview \`HHBA_MATCH_BACKGROUND\` service binding, so live V5 execution is intentionally not enabled for this test.
