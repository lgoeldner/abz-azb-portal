-- Every non-deleted user is a member of the Jahrgang: voter, person-poll candidate and
-- participation-eligible by status alone. The cohort_member flag (false = "guest") is gone.
DROP FUNCTION portal_provision_user(uuid,text,text,text,text,boolean);
CREATE FUNCTION portal_provision_user(p_id uuid,p_email text,p_name text,p_role text DEFAULT NULL,p_status text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql AS $$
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
 INSERT INTO users(id,login_email,name,role,status)
 VALUES(uid,p_email,p_name,COALESCE(p_role,'student'),COALESCE(p_status,'commissioned'))
 ON CONFLICT(id) DO UPDATE SET login_email=EXCLUDED.login_email,name=EXCLUDED.name,role=COALESCE(p_role,users.role),status=COALESCE(p_status,users.status);
 INSERT INTO user_operator_audit(user_id,action) VALUES(uid,'user.provisioned');
 RETURN uid;
END $$;

ALTER TABLE users DROP COLUMN cohort_member;
