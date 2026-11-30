-- User lifecycle state machine (docs/user-lifecycle-plan.md). users.status is the single source of truth.
-- admitted and login_enabled stay readable as generated columns; every writer must set status.

-- Backfill and column swaps rewrite rows the access guards would reject (erased rows, access changes).
ALTER TABLE users DISABLE TRIGGER USER;

ALTER TABLE users ADD COLUMN status text;
UPDATE users SET status = CASE
 WHEN erased_at IS NOT NULL THEN 'deleted'
 WHEN admitted AND login_enabled THEN 'active'
 ELSE 'commissioned' END;
ALTER TABLE users
 ALTER COLUMN status SET DEFAULT 'active',
 ALTER COLUMN status SET NOT NULL,
 ADD CONSTRAINT users_status_check CHECK (status IN ('commissioned','active','disabled','deleted')),
 ADD CONSTRAINT users_deleted_erased_check CHECK ((status='deleted') = (erased_at IS NOT NULL));

ALTER TABLE users DROP COLUMN admitted, DROP COLUMN login_enabled;
ALTER TABLE users
 ADD COLUMN admitted boolean GENERATED ALWAYS AS (status='active') STORED,
 ADD COLUMN login_enabled boolean GENERATED ALWAYS AS (status IN ('active','disabled')) STORED;

-- Numbered tombstones: "Gelöschte Person #001". Existing tombstones get numbers in erasure order.
CREATE SEQUENCE user_deleted_no_seq;
ALTER TABLE users ADD COLUMN deleted_no integer UNIQUE;
UPDATE users u SET deleted_no=n.no, name='Gelöschte Person #'||CASE WHEN n.no<1000 THEN lpad(n.no::text,3,'0') ELSE n.no::text END
 FROM (SELECT id, nextval('user_deleted_no_seq')::integer AS no FROM (SELECT id FROM users WHERE erased_at IS NOT NULL ORDER BY erased_at,id) o) n
 WHERE u.id=n.id;
ALTER TABLE users ADD CONSTRAINT users_deleted_no_check CHECK (deleted_no IS NULL OR status='deleted');
ALTER TABLE users ENABLE TRIGGER USER;

-- Recovery record written by the web delete. No API reads it; the GDPR erase removes the row.
CREATE TABLE deleted_users (
 user_id uuid PRIMARY KEY,
 name text NOT NULL,
 login_email text,
 role text NOT NULL,
 deleted_at timestamptz NOT NULL DEFAULT now(),
 deleted_by uuid
);

CREATE FUNCTION portal_user_status_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 IF (OLD.status,NEW.status) IN (('commissioned','active'),('active','disabled'),('disabled','active'),('commissioned','deleted'),('disabled','deleted')) THEN RETURN NEW; END IF;
 -- Only the GDPR erase may delete a user who is still active; it sets this transaction-local flag.
 IF OLD.status='active' AND NEW.status='deleted' AND current_setting('portal.gdpr_erase',true)='on' THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'invalid user status transition % -> %',OLD.status,NEW.status USING ERRCODE='23514';
END $$;
CREATE TRIGGER user_status_transition BEFORE UPDATE OF status ON users FOR EACH ROW EXECUTE FUNCTION portal_user_status_guard();

-- Generated columns are not readable in BEFORE triggers, so both guards work on status.
CREATE OR REPLACE FUNCTION portal_user_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE others integer; real_auth boolean; losing boolean;
BEGIN
 -- Library verification/name/timestamp writes cannot wait on a separate
 -- connection's confirmation lock. Only identity/access changes need it.
 IF TG_OP='UPDATE' AND NEW.login_email IS NOT DISTINCT FROM OLD.login_email
  AND NEW.role=OLD.role AND NEW.status=OLD.status THEN
  NEW.updated_at:=now(); RETURN NEW;
 END IF;
 PERFORM pg_advisory_xact_lock(74120984);
 SELECT COALESCE((SELECT mode='better_auth' FROM auth_runtime_state WHERE singleton),false) INTO real_auth;
 IF TG_OP='DELETE' THEN losing:=true;
 ELSE
  NEW.login_email:=NULLIF(lower(btrim(NEW.login_email)),'');
  IF NEW.login_email IS NOT NULL THEN
   IF NEW.login_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR length(NEW.login_email)>254 OR NEW.login_email ~ '[[:cntrl:]<>]' THEN RAISE EXCEPTION 'invalid login email' USING ERRCODE='23514'; END IF;
   IF EXISTS(SELECT 1 FROM retired_login_emails WHERE email=NEW.login_email AND user_id<>NEW.id AND reusable_after>now()) THEN RAISE EXCEPTION 'login email is temporarily unavailable' USING ERRCODE='23514'; END IF;
  END IF;
  NEW.updated_at:=now();
  losing:=NEW.role<>'admin' OR NEW.status<>'active' OR (real_auth AND NEW.login_email IS NULL);
 END IF;
 IF TG_OP<>'INSERT' AND OLD.role='admin' AND OLD.status='active' AND (NOT real_auth OR OLD.login_email IS NOT NULL) AND losing THEN
  SELECT count(*) INTO others FROM users WHERE id<>OLD.id AND role='admin' AND status='active' AND (NOT real_auth OR login_email IS NOT NULL);
  IF others=0 THEN RAISE EXCEPTION 'last usable administrator cannot be removed' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

-- Sessions end when a user stops being active (a disabled user signs in again to see the appeal screen) or loses
-- login access altogether. Otherwise identical to 021.
CREATE OR REPLACE FUNCTION portal_user_auth_revoke() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE changed_email boolean; lost_access boolean;
BEGIN
 changed_email:=TG_OP='DELETE';
 lost_access:=false;
 IF TG_OP='UPDATE' THEN
  changed_email:=OLD.login_email IS DISTINCT FROM NEW.login_email;
  lost_access:=(OLD.status='active' AND NEW.status<>'active') OR (OLD.status='disabled' AND NEW.status='deleted');
 END IF;
 IF changed_email OR lost_access THEN
  DELETE FROM sessions WHERE user_id=OLD.id;
  DELETE FROM auth_sessions WHERE user_id=OLD.id;
  DELETE FROM auth_verifications WHERE CASE WHEN value IS JSON OBJECT THEN value::jsonb->'userData'->>'id'=OLD.id::text ELSE false END;
  IF OLD.login_email IS NOT NULL THEN
   DELETE FROM auth_verifications WHERE CASE WHEN value IS JSON OBJECT THEN lower(value::jsonb->>'email')=OLD.login_email ELSE false END;
  END IF;
 END IF;
 IF changed_email THEN
  DELETE FROM auth_passkeys WHERE user_id=OLD.id;
  DELETE FROM auth_accounts WHERE user_id=OLD.id AND provider_id='google';
 END IF;
 IF changed_email AND OLD.login_email IS NOT NULL THEN
  INSERT INTO retired_login_emails(email,user_id,reusable_after) VALUES(OLD.login_email,OLD.id,now()+interval '20 minutes')
   ON CONFLICT(email) DO UPDATE SET user_id=EXCLUDED.user_id,reusable_after=GREATEST(retired_login_emails.reusable_after,EXCLUDED.reusable_after);
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF changed_email THEN NEW.email_verified:=false; END IF;
 RETURN NEW;
END $$;

DROP FUNCTION portal_provision_user(uuid,text,text,text,boolean,boolean,boolean);
CREATE FUNCTION portal_provision_user(p_id uuid,p_email text,p_name text,p_role text DEFAULT NULL,p_status text DEFAULT NULL,p_cohort_member boolean DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE uid uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(74120984);
 p_email:=lower(btrim(p_email)); p_name:=btrim(p_name);
 IF p_email IS NULL OR p_email='' OR p_name IS NULL OR p_name='' OR length(p_name)>200 THEN RAISE EXCEPTION 'name and email required' USING ERRCODE='23514'; END IF;
 -- Deleting is a separate, audited action; provisioning never creates or revives a deleted user.
 IF p_status IS NOT NULL AND p_status NOT IN ('commissioned','active','disabled') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='23514'; END IF;
 IF p_id IS NULL THEN SELECT id INTO uid FROM users WHERE login_email=p_email; ELSE uid:=p_id; END IF;
 IF uid IS NULL THEN uid:=gen_random_uuid(); END IF;
 IF EXISTS(SELECT 1 FROM users WHERE login_email=p_email AND id<>uid) THEN RAISE EXCEPTION 'identity conflict' USING ERRCODE='23505'; END IF;
 INSERT INTO users(id,login_email,name,role,status,cohort_member)
 VALUES(uid,p_email,p_name,COALESCE(p_role,'student'),COALESCE(p_status,'commissioned'),COALESCE(p_cohort_member,false))
 ON CONFLICT(id) DO UPDATE SET login_email=EXCLUDED.login_email,name=EXCLUDED.name,role=COALESCE(p_role,users.role),status=COALESCE(p_status,users.status),cohort_member=COALESCE(p_cohort_member,users.cohort_member);
 INSERT INTO user_operator_audit(user_id,action) VALUES(uid,'user.provisioned');
 RETURN uid;
END $$;

CREATE OR REPLACE FUNCTION portal_disable_user(p_id uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(74120984);
 UPDATE users SET status='disabled' WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown user' USING ERRCODE='23514'; END IF;
 INSERT INTO user_operator_audit(user_id,action) VALUES(p_id,'user.disabled');
END $$;
