-- Shared, anonymous upstream 429 backoff. Apply before the V5 provider
-- backpressure feature flag is enabled. No user or model payload is stored.
CREATE TABLE IF NOT EXISTS hhba_v5_provider_backpressure(
 id INTEGER PRIMARY KEY CHECK(id=1),
 blocked_until_ms INTEGER NOT NULL DEFAULT 0 CHECK(blocked_until_ms>=0),
 updated_at_ms INTEGER NOT NULL DEFAULT 0 CHECK(updated_at_ms>=0)
);
INSERT OR IGNORE INTO hhba_v5_provider_backpressure(id,blocked_until_ms,updated_at_ms)
 VALUES(1,0,0);
