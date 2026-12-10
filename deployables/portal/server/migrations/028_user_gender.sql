-- Stored only: no API type exposes it yet. NULL means unknown; erasure clears it.
ALTER TABLE users ADD COLUMN gender text CHECK (gender IN ('m','w'));
