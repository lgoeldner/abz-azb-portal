-- Coordinate the backfill and trigger installation with session issuance and account changes.
SELECT pg_advisory_xact_lock(74120984);
LOCK TABLE users, auth_sessions, sessions IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE analytics_tracking (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    started_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
INSERT INTO analytics_tracking DEFAULT VALUES;

CREATE TABLE analytics_sign_ins (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    signed_in_at timestamptz NOT NULL
);
CREATE INDEX analytics_sign_ins_user_latest_idx ON analytics_sign_ins(user_id, signed_in_at DESC, id DESC);
CREATE INDEX analytics_sign_ins_at_idx ON analytics_sign_ins(signed_in_at);

CREATE TABLE analytics_sign_in_summary (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    first_sign_in_at timestamptz NOT NULL,
    last_sign_in_at timestamptz NOT NULL,
    CHECK (first_sign_in_at <= last_sign_in_at)
);

-- A rolling window uses local midnights, including across daylight saving changes.
CREATE FUNCTION portal_analytics_day_start(days_ago integer) RETURNS timestamptz
LANGUAGE sql STABLE STRICT AS $$
    SELECT (((now() AT TIME ZONE 'Europe/Berlin')::date - days_ago)::timestamp AT TIME ZONE 'Europe/Berlin')
$$;

-- Session creation time survives only for Better Auth rows still in the database.
INSERT INTO analytics_sign_in_summary(user_id, first_sign_in_at, last_sign_in_at)
SELECT s.user_id, min(s.created_at), max(s.created_at)
FROM auth_sessions s JOIN users u ON u.id=s.user_id
WHERE u.login_enabled
GROUP BY s.user_id;

INSERT INTO analytics_sign_ins(user_id, signed_in_at)
SELECT s.user_id, s.created_at
FROM auth_sessions s JOIN users u ON u.id=s.user_id
WHERE u.login_enabled AND s.created_at>=portal_analytics_day_start(89);

CREATE FUNCTION portal_record_sign_in() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sign_in_time timestamptz;
BEGIN
    -- Hold the user row against account deletion until the new session and event commit together.
    PERFORM 1 FROM users WHERE id=NEW.user_id AND login_enabled FOR SHARE;
    IF NOT FOUND THEN RETURN NEW; END IF;

    IF TG_TABLE_NAME='auth_sessions' THEN
        sign_in_time:=NEW.created_at;
    ELSE
        sign_in_time:=statement_timestamp();
    END IF;

    INSERT INTO analytics_sign_ins(user_id, signed_in_at) VALUES (NEW.user_id, sign_in_time);
    INSERT INTO analytics_sign_in_summary(user_id, first_sign_in_at, last_sign_in_at)
    VALUES (NEW.user_id, sign_in_time, sign_in_time)
    ON CONFLICT (user_id) DO UPDATE SET
        first_sign_in_at=LEAST(analytics_sign_in_summary.first_sign_in_at, EXCLUDED.first_sign_in_at),
        last_sign_in_at=GREATEST(analytics_sign_in_summary.last_sign_in_at, EXCLUDED.last_sign_in_at);
    RETURN NEW;
END $$;

-- AFTER INSERT runs only for an inserted session row, including when a retry uses ON CONFLICT.
CREATE TRIGGER auth_sessions_sign_in AFTER INSERT ON auth_sessions
FOR EACH ROW EXECUTE FUNCTION portal_record_sign_in();
CREATE TRIGGER sessions_sign_in AFTER INSERT ON sessions
FOR EACH ROW EXECUTE FUNCTION portal_record_sign_in();

CREATE FUNCTION portal_erase_sign_ins() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM analytics_sign_ins WHERE user_id=NEW.id;
    DELETE FROM analytics_sign_in_summary WHERE user_id=NEW.id;
    RETURN NEW;
END $$;

-- Web and CLI deletion both commit the same tombstone transition.
CREATE TRIGGER users_erase_sign_ins AFTER UPDATE OF status ON users
FOR EACH ROW WHEN (OLD.status<>'deleted' AND NEW.status='deleted')
EXECUTE FUNCTION portal_erase_sign_ins();
