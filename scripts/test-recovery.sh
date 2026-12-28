#!/usr/bin/env bash
set -Eeuo pipefail

# A real, local-only backup/restore drill. All names are unique and cleanup is
# limited to resources created by this invocation.
root=$(cd "$(dirname "$0")/.." && pwd)
# Uses the current Docker context; set DOCKER_CONTEXT to pick another.
dc() { docker "$@"; }

if ! dc info >/dev/null 2>&1; then
  echo "Docker engine is unavailable (context: $(docker context show 2>/dev/null))" >&2
  exit 2
fi

suffix="$(date +%s)-$$-${RANDOM}"
prefix="portal-recovery-${suffix}"
network="$prefix-net"
pg="$prefix-db"
db_volume="$prefix-db-data"
uploads_volume="$prefix-uploads"
repo_volume="$prefix-repo"
status_volume="$prefix-status"
restored_volume="$prefix-restored-uploads"
s3mock="$prefix-s3mock"
portal_image=${PORTAL_IMAGE:-"$prefix-portal:local"}
backup_image=${BACKUP_IMAGE:-"$prefix-backup:local"}
remove_portal_image=0
remove_backup_image=0

cleanup() {
  local code=$?
  dc rm -f "$pg" "$s3mock" >/dev/null 2>&1 || true
  dc volume rm "$db_volume" "$uploads_volume" "$repo_volume" "$status_volume" "$restored_volume" >/dev/null 2>&1 || true
  dc network rm "$network" >/dev/null 2>&1 || true
  [[ "$remove_portal_image" == 0 ]] || dc image rm "$portal_image" >/dev/null 2>&1 || true
  [[ "$remove_backup_image" == 0 ]] || dc image rm "$backup_image" >/dev/null 2>&1 || true
  exit "$code"
}
trap cleanup EXIT INT TERM

if [[ -z "${PORTAL_IMAGE:-}" ]]; then
  dc build -t "$portal_image" -f "$root/deployables/portal/Dockerfile" "$root/deployables/portal"
  remove_portal_image=1
fi
if [[ -z "${BACKUP_IMAGE:-}" ]]; then
  dc build -t "$backup_image" -f "$root/deployables/backup/Dockerfile" "$root/deployables/backup"
  remove_backup_image=1
fi

dc network create "$network" >/dev/null
dc volume create "$db_volume" >/dev/null
dc volume create "$uploads_volume" >/dev/null
dc volume create "$repo_volume" >/dev/null
dc volume create "$status_volume" >/dev/null
dc volume create "$restored_volume" >/dev/null

dc run -d --name "$pg" --network "$network" \
  -e POSTGRES_DB=portal -e POSTGRES_USER=portal -e POSTGRES_PASSWORD=recovery-only \
  -v "$db_volume:/var/lib/postgresql" postgres:18-alpine >/dev/null
# Probe over TCP: during init the image runs a socket-only temporary server that pg_isready would accept.
for attempt in $(seq 1 60); do
  if dc exec "$pg" pg_isready -h 127.0.0.1 -U portal -d portal >/dev/null 2>&1; then break; fi
  if [[ "$attempt" == 60 ]]; then echo 'Disposable PostgreSQL did not become ready' >&2; exit 1; fi
  sleep 1
done

db_url="postgres://portal:recovery-only@${pg}:5432/portal?sslmode=disable"
app_env=(--network "$network" -e APP_ENV=development -e AUTH_MODE=mock \
  -e DATABASE_URL="$db_url" -e PUBLIC_URL=http://127.0.0.1:8080 \
  -e AUTH_INTERNAL_URL=http://auth:3000 \
  -e AUTH_SERVICE_SECRET=recovery-service-secret-at-least-32-bytes \
  -e SESSION_SECRET=recovery-drill-only-secret-at-least-32-bytes \
  -e MAIL_PROVIDER=capture -e REMINDERS_ENABLED=false)
dc run --rm "${app_env[@]}" "$portal_image" migrate
dc run --rm "${app_env[@]}" "$portal_image" seed

# Add a real immutable file and matching attachment row, plus a named ballot.
# The fixed fixture has no personal or production content.
attachment_id=50000000-0000-4000-8000-000000000001
original_key="$attachment_id.original"
preview_key="$attachment_id.preview.jpg"
original_hash=$(printf 'recovery drill attachment v1\n' | dc run --rm -i alpine:3.22 sha256sum | awk '{print $1}')
dc run --rm -i -v "$uploads_volume:/uploads" alpine:3.22 sh -c \
  'printf "recovery drill attachment v1\\n" > /uploads/50000000-0000-4000-8000-000000000001.original && printf "recovery drill preview v1\\n" > /uploads/50000000-0000-4000-8000-000000000001.preview.jpg && chown 10001:10001 /uploads/*'
dc exec -i "$pg" psql -X -v ON_ERROR_STOP=1 -U portal -d portal \
  -v attachment_id="$attachment_id" -v original_hash="$original_hash" \
  -v original_key="$original_key" -v preview_key="$preview_key" <<'SQL'
-- Consent proof must survive recovery, or every restored user would be asked again without a record.
INSERT INTO consents(user_id,version,accepted_at) VALUES ('00000000-0000-4000-8000-000000000003','recovery-fixture','2026-11-01T10:00:00Z');
-- A referral must retain the exact person, text and version awaiting their decision.
UPDATE categories SET needs_moderation=true WHERE id='10000000-0000-4000-8000-000000000005';
INSERT INTO steckbrief_suggestions(id,category_id,author_id,target_id,question,body,status,version,idempotency_key,request_hash)
VALUES ('71000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000005',
        '00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',
        'erinnerung','Recovery fixture','referred',2,'71000000-0000-4000-8000-000000000002','recovery');
-- Independent repeatability and a filled one-off photo slot must survive recovery.
INSERT INTO categories(id,name,description,kind,repeatable,ongoing,closes_at)
VALUES ('70000000-0000-4000-8000-000000000001','Ein Foto pro Person','Recovery fixture','photo',false,false,now()+interval '30 days');
INSERT INTO submissions(id,category_id,author_id,title,body,context,idempotency_key,request_hash)
VALUES ('70000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','Ein Foto','','','recovery-one-off','recovery');
INSERT INTO attachments(id,submission_id,filename,mime_type,size_bytes,sha256,storage_key,preview_key)
VALUES (:'attachment_id','20000000-0000-4000-8000-000000000004','drill.png','image/png',29,:'original_hash',:'original_key',:'preview_key');
UPDATE categories SET max_choices=2 WHERE id='30000000-0000-4000-8000-000000000002';
INSERT INTO ballots(poll_id,user_id,option_id)
VALUES ('30000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000201');
INSERT INTO ballots(poll_id,user_id,option_id)
SELECT poll_id,'00000000-0000-4000-8000-000000000003',id FROM poll_options
WHERE poll_id='30000000-0000-4000-8000-000000000002' AND id<>'40000000-0000-4000-8000-000000000201' ORDER BY position LIMIT 1;
INSERT INTO ballot_audit(id,poll_id,user_id,option_id)
VALUES ('50000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000201');
INSERT INTO ballot_audit(id,poll_id,user_id,option_id,ballot_id)
SELECT gen_random_uuid(),poll_id,user_id,option_id,'50000000-0000-4000-8000-000000000003'
FROM ballots WHERE poll_id='30000000-0000-4000-8000-000000000002';
UPDATE categories SET max_choices=2 WHERE id='30000000-0000-4000-8000-000000000001';
INSERT INTO ballots(poll_id,user_id,option_id)
SELECT poll_id,'00000000-0000-4000-8000-000000000004',id FROM poll_options
WHERE poll_id='30000000-0000-4000-8000-000000000001' ORDER BY position LIMIT 2;
INSERT INTO ballot_audit(id,poll_id,user_id,option_id,ballot_id)
SELECT gen_random_uuid(),poll_id,user_id,option_id,'50000000-0000-4000-8000-000000000004'
FROM ballots WHERE poll_id='30000000-0000-4000-8000-000000000001';
-- Word portraits preserve phrase mode, originals, moderation (including merged/excluded
-- labels), current votes and named history as part of the same recovery set.
INSERT INTO categories(id,name,description,kind,status,max_choices,opened_at,allow_phrases)
VALUES ('60000000-0000-4000-8000-000000000001','Recovery word portrait','','words','open',3,now(),true);
INSERT INTO poll_options(id,poll_id,label,position,word_label,excluded,moderation_version) VALUES
('60000000-0000-4000-8000-000000000101','60000000-0000-4000-8000-000000000001','chaos, aber gemeinsam',0,'gemeinsames chaos',false,2),
('60000000-0000-4000-8000-000000000102','60000000-0000-4000-8000-000000000001','gemeinsames chaos',1,NULL,false,1),
('60000000-0000-4000-8000-000000000103','60000000-0000-4000-8000-000000000001','ausgeblendet',2,NULL,true,2);
INSERT INTO ballots(poll_id,user_id,option_id)
SELECT poll_id,'00000000-0000-4000-8000-000000000003',id FROM poll_options
WHERE poll_id='60000000-0000-4000-8000-000000000001';
INSERT INTO ballot_audit(id,poll_id,user_id,option_id,ballot_id)
SELECT gen_random_uuid(),poll_id,user_id,option_id,'60000000-0000-4000-8000-000000000201'
FROM ballots WHERE poll_id='60000000-0000-4000-8000-000000000001';
-- A Duo poll keeps its flag, two-choice limit and a pair vote (two rows under one ballot_id).
INSERT INTO categories(id,name,description,kind,status,max_choices,opened_at,all_people,duo)
VALUES ('61000000-0000-4000-8000-000000000001','Recovery duo poll','','person','open',2,now(),false,true);
INSERT INTO poll_options(id,poll_id,label,position,user_id) VALUES
('61000000-0000-4000-8000-000000000101','61000000-0000-4000-8000-000000000001','Mia',0,'00000000-0000-4000-8000-000000000003'),
('61000000-0000-4000-8000-000000000102','61000000-0000-4000-8000-000000000001','Leon',1,'00000000-0000-4000-8000-000000000004');
INSERT INTO ballots(poll_id,user_id,ballot_id,option_id)
SELECT poll_id,'00000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000201',id FROM poll_options
WHERE poll_id='61000000-0000-4000-8000-000000000001';
INSERT INTO ballot_audit(id,poll_id,user_id,option_id,ballot_id)
SELECT gen_random_uuid(),poll_id,user_id,option_id,ballot_id
FROM ballots WHERE poll_id='61000000-0000-4000-8000-000000000001';
-- Reconstruct the legacy representation on this disposable database and
-- apply the lifecycle and exact-choice migrations before taking the snapshot.
UPDATE categories SET status='draft' WHERE id='60000000-0000-4000-8000-000000000001';
ALTER TABLE categories DROP COLUMN hidden;
ALTER TABLE categories DROP COLUMN exact_choices;
DELETE FROM schema_migrations WHERE version IN ('027_poll_lifecycle.sql','030_exact_person_polls.sql');
SQL
dc run --rm "${app_env[@]}" "$portal_image" migrate
dc exec -i "$pg" psql -X -v ON_ERROR_STOP=1 -U portal -d portal <<'SQL'
INSERT INTO categories(id,name,kind,status,max_choices,opened_at,all_people,exact_choices)
VALUES ('62000000-0000-4000-8000-000000000001','Recovery exact person poll','person','open',2,now(),false,true);
INSERT INTO poll_options(id,poll_id,label,position,user_id)
SELECT gen_random_uuid(),'62000000-0000-4000-8000-000000000001',label,position,user_id
FROM poll_options WHERE poll_id='61000000-0000-4000-8000-000000000001';
INSERT INTO ballots(poll_id,user_id,ballot_id,option_id)
SELECT poll_id,'00000000-0000-4000-8000-000000000002','62000000-0000-4000-8000-000000000201',id
FROM poll_options WHERE poll_id='62000000-0000-4000-8000-000000000001';
SQL

# Recovery must revoke every credential that could outlive the point-in-time
# restore and cancel queued work without refunding ambiguous quota.
dc exec -i "$pg" psql -X -v ON_ERROR_STOP=1 -U portal -d portal <<'SQL'
INSERT INTO sessions(token_hash,user_id,csrf,expires_at)
VALUES ('restore-revoke-session','00000000-0000-4000-8000-000000000003','restore-csrf',now()+interval '1 day');
INSERT INTO auth_sessions(id,expires_at,token,user_id)
VALUES ('90000000-0000-4000-8000-000000000010',now()+interval '1 day','restore-auth-session','00000000-0000-4000-8000-000000000003');
INSERT INTO auth_verifications(id,identifier,value,expires_at)
VALUES ('90000000-0000-4000-8000-000000000011','restore@example.invalid','restore-verification',now()+interval '1 day');
INSERT INTO auth_passkeys(id,user_id,credential_id,public_key,counter,device_type,backed_up)
VALUES ('90000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000003','restore-passkey','fixture-public-key',0,'singleDevice',false);
INSERT INTO auth_accounts(id,account_id,provider_id,user_id,access_token)
VALUES ('90000000-0000-4000-8000-000000000012','restore-account','test-provider','00000000-0000-4000-8000-000000000003','fixture-token'),
       ('90000000-0000-4000-8000-000000000014','restore-google-subject','google','00000000-0000-4000-8000-000000000003',NULL);
INSERT INTO mail_policy(id) VALUES (1);
INSERT INTO mail_messages(id,user_id,category_id,kind,status)
VALUES
('90000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','reminder','queued'),
('90000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','login','accepted');
INSERT INTO mail_destinations(message_id,recipient_snapshot)
VALUES
('90000000-0000-4000-8000-000000000020','restore@example.invalid'),
('90000000-0000-4000-8000-000000000021','restore@example.invalid');
INSERT INTO mail_attempts(id,message_id,attempt_number,status,started_at,finished_at)
VALUES
('90000000-0000-4000-8000-000000000030','90000000-0000-4000-8000-000000000020',1,'started',now(),NULL),
('90000000-0000-4000-8000-000000000031','90000000-0000-4000-8000-000000000021',1,'accepted',now(),now());
INSERT INTO mail_reservations(id,message_id,attempt_id,quota_day,kind,state)
VALUES
('90000000-0000-4000-8000-000000000040','90000000-0000-4000-8000-000000000020','90000000-0000-4000-8000-000000000030',current_date,'reminder','reserved'),
('90000000-0000-4000-8000-000000000041','90000000-0000-4000-8000-000000000021','90000000-0000-4000-8000-000000000031',current_date,'login','consumed');
INSERT INTO mail_delivery_events(id,message_id,dedup_key,status,occurred_at)
VALUES ('90000000-0000-4000-8000-000000000050','90000000-0000-4000-8000-000000000021','restore-delivery-event','delivered',now());
INSERT INTO mail_reminder_jobs(id,user_id,category_id,closes_at,milestone,dedup_key,status)
VALUES ('90000000-0000-4000-8000-000000000060','00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001',now()+interval '24 hours',24,'restore-reminder-job','queued');
INSERT INTO area_reviewers(area_id,user_id) VALUES ('60000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003');
INSERT INTO tickets(id,type,title,area_id,created_by,size,goal,est_pages,status)
VALUES ('90000000-0000-4000-8000-000000000070','artikel','restore-ticket','60000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','M','restore goal',2,'done');
INSERT INTO ticket_assignees(ticket_id,user_id) VALUES ('90000000-0000-4000-8000-000000000070','00000000-0000-4000-8000-000000000003');
INSERT INTO ticket_events(id,ticket_id,actor_id,kind,body) VALUES ('90000000-0000-4000-8000-000000000071','90000000-0000-4000-8000-000000000070','00000000-0000-4000-8000-000000000003','comment','restore comment');
INSERT INTO ticket_reviews(ticket_id,user_id,round,verdict,binding) VALUES ('90000000-0000-4000-8000-000000000070','00000000-0000-4000-8000-000000000003',1,'approve',true);
INSERT INTO documents(id,title,kind,body,created_by,updated_by) VALUES ('90000000-0000-4000-8000-000000000072','restore-document','meeting','restore body','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000003');
INSERT INTO document_views(document_id,user_id) VALUES ('90000000-0000-4000-8000-000000000072','00000000-0000-4000-8000-000000000003');
SQL

capture_signature() {
  local database=$1 table source
  for table in users categories submissions revisions attachments corrections poll_options ballots ballot_audit audit_events schema_migrations auth_accounts auth_rate_limits auth_email_rate_limits mail_policy mail_delivery_events mail_admin_events areas area_reviewers tickets ticket_assignees ticket_former_assignees ticket_events ticket_reviews documents document_views; do
    source=$table
    # Restore deletes Google bindings on purpose (checked below); everything else must match.
    [[ $table == auth_accounts ]] && source="(SELECT * FROM auth_accounts WHERE provider_id<>'google')"
    dc exec -e PGDATABASE="$database" "$pg" psql -X -qAt -U portal -c \
      "SELECT '$table',count(*),COALESCE(md5(string_agg(row_to_json(t)::text,E'\\n' ORDER BY row_to_json(t)::text)),'') FROM $source t" \
      | tr -d '\r'
  done
}

before_signature=$(capture_signature portal)
before_uploads=$(dc run --rm -v "$uploads_volume:/uploads:ro" alpine:3.22 sh -c 'cd /uploads && find . -type f -print0 | sort -z | xargs -0 sha256sum')

dc run --rm --network "$network" -v "$uploads_volume:/uploads:ro" \
  -v "$repo_volume:/repo" -v "$status_volume:/status" \
  -e RESTIC_REPOSITORY=/repo -e RESTIC_PASSWORD=recovery-drill-only \
  --entrypoint restic "$backup_image" init
dc run --rm --network "$network" -v "$uploads_volume:/uploads:ro" \
  -v "$repo_volume:/repo" -v "$status_volume:/status" \
  -e PGHOST="$pg" -e PGPORT=5432 -e PGDATABASE=portal -e PGUSER=portal \
  -e PGPASSWORD=recovery-only -e PGSSLMODE=disable \
  -e RESTIC_REPOSITORY=/repo -e RESTIC_PASSWORD=recovery-drill-only \
  -e BACKUP_HEARTBEAT_URL=file:///etc/hostname -e BACKUP_STATUS_FILE=/status/status.json \
  -e UPLOAD_DIR=/uploads -e BACKUP_ONCE=1 -e APP_VERSION=recovery-drill \
  "$backup_image"

snapshot=$(dc run --rm --network "$network" -v "$repo_volume:/repo" \
  -e RESTIC_REPOSITORY=/repo -e RESTIC_PASSWORD=recovery-drill-only \
  --entrypoint restic "$backup_image" snapshots --json \
  | sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([a-f0-9]*\)".*/\1/p' | head -n 1)
if [[ -z "$snapshot" ]]; then echo 'Backup did not create a Restic snapshot' >&2; exit 1; fi

restore_env=(--network "$network" -v "$repo_volume:/repo" \
  -e RESTIC_REPOSITORY=/repo -e RESTIC_PASSWORD=recovery-drill-only \
  -e RESTORE_SNAPSHOT="$snapshot" -e RESTORE_ACK=I_CONFIRM_DISPOSABLE_RESTORE)

# Confirm the production safety gate with a deliberately non-empty disposable DB.
dc exec "$pg" createdb -U portal portal_restore_nonempty
dc exec -e PGDATABASE=portal_restore_nonempty "$pg" psql -X -v ON_ERROR_STOP=1 -U portal \
  -c 'CREATE TABLE sentinel(id integer PRIMARY KEY)'
if dc run --rm "${restore_env[@]}" -e RESTORE_DATABASE_URL="postgres://portal:recovery-only@${pg}:5432/portal_restore_nonempty?sslmode=disable" \
  -e RESTORE_UPLOAD_DIR=/restore-target -v "$restored_volume:/restore-target" \
  --entrypoint /usr/local/bin/restore.sh "$backup_image"; then
  echo 'Restore unexpectedly accepted a non-empty target database' >&2
  exit 1
fi

dc exec "$pg" createdb -U portal portal_restore
dc run --rm "${restore_env[@]}" -e RESTORE_DATABASE_URL="postgres://portal:recovery-only@${pg}:5432/portal_restore?sslmode=disable" \
  -e RESTORE_UPLOAD_DIR=/restore-target -v "$restored_volume:/restore-target" \
  --entrypoint /usr/local/bin/restore.sh "$backup_image"

after_signature=$(capture_signature portal_restore)
if [[ "$before_signature" != "$after_signature" ]]; then
  diff -u <(printf '%s\n' "$before_signature") <(printf '%s\n' "$after_signature") || true
  echo 'Restored table counts or contents differ from the source database' >&2
  exit 1
fi
after_uploads=$(dc run --rm -v "$restored_volume:/uploads:ro" alpine:3.22 sh -c 'cd /uploads && find . -type f -print0 | sort -z | xargs -0 sha256sum')
if [[ "$before_uploads" != "$after_uploads" ]]; then
  diff -u <(printf '%s\n' "$before_uploads") <(printf '%s\n' "$after_uploads") || true
  echo 'Restored upload file hashes differ from the source volume' >&2
  exit 1
fi
if ! dc exec "$pg" psql -X -qAt -U portal -d portal_restore -c \
  "SELECT count(*) FROM attachments a WHERE a.id='$attachment_id' AND a.sha256='$original_hash'" | grep -x 1 >/dev/null; then
  echo 'Restored attachment reference does not match its immutable file hash' >&2
  exit 1
fi

check_count() {
  local label=$1 query=$2 expected=$3 actual
  actual=$(dc exec "$pg" psql -X -qAt -U portal -d portal_restore -c "$query" | tr -d '\r')
  if [[ "$actual" != "$expected" ]]; then
    echo "Unexpected restored recovery state for $label: got $actual, expected $expected" >&2
    exit 1
  fi
}
check_count 'migrated hidden poll lifecycle' "SELECT count(*) FROM categories WHERE id='60000000-0000-4000-8000-000000000001' AND status='closed' AND hidden AND opened_at IS NOT NULL" 1
check_count 'duo poll flag and pair ballot' "SELECT (SELECT count(*) FROM categories WHERE id='61000000-0000-4000-8000-000000000001' AND duo AND NOT exact_choices AND kind='person' AND max_choices=2)*10+(SELECT count(*) FROM ballots WHERE poll_id='61000000-0000-4000-8000-000000000001' AND ballot_id='61000000-0000-4000-8000-000000000201')" 12
check_count 'exact person poll flag and ballot' "SELECT (SELECT count(*) FROM categories WHERE id='62000000-0000-4000-8000-000000000001' AND exact_choices AND NOT duo AND kind='person' AND max_choices=2)*10+(SELECT count(*) FROM ballots WHERE poll_id='62000000-0000-4000-8000-000000000001' AND ballot_id='62000000-0000-4000-8000-000000000201')" 12
check_count 'legacy Go sessions' 'SELECT count(*) FROM sessions' 0
check_count 'consent proof' "SELECT count(*) FROM consents WHERE user_id='00000000-0000-4000-8000-000000000003' AND version='recovery-fixture' AND accepted_at='2026-11-01T10:00:00Z'" 1
check_count 'marked moderation collection' "SELECT count(*) FROM categories WHERE id='10000000-0000-4000-8000-000000000005' AND needs_moderation" 1
check_count 'referred Steckbrief suggestion' "SELECT count(*) FROM steckbrief_suggestions WHERE category_id='10000000-0000-4000-8000-000000000005' AND author_id='00000000-0000-4000-8000-000000000003' AND target_id='00000000-0000-4000-8000-000000000004' AND question='erinnerung' AND body='Recovery fixture' AND status='referred' AND version=2 AND idempotency_key='71000000-0000-4000-8000-000000000002'" 1
check_count 'Better Auth sessions' 'SELECT count(*) FROM auth_sessions' 0
check_count 'sign-in detail preservation' "SELECT count(*) FROM analytics_sign_ins WHERE user_id='00000000-0000-4000-8000-000000000003'" 2
check_count 'sign-in summary preservation' "SELECT count(*) FROM analytics_sign_in_summary WHERE user_id='00000000-0000-4000-8000-000000000003'" 1
check_count 'Better Auth verification tokens' 'SELECT count(*) FROM auth_verifications' 0
check_count 'passkeys' 'SELECT count(*) FROM auth_passkeys' 0
check_count 'google bindings' "SELECT count(*) FROM auth_accounts WHERE provider_id='google'" 0
check_count 'preserved provider account' "SELECT count(*) FROM auth_accounts WHERE id='90000000-0000-4000-8000-000000000012' AND access_token='fixture-token'" 1
check_count 'queued message cancellation' "SELECT count(*) FROM mail_messages WHERE id='90000000-0000-4000-8000-000000000020' AND status='cancelled'" 1
check_count 'accepted message preservation' "SELECT count(*) FROM mail_messages WHERE id='90000000-0000-4000-8000-000000000021' AND status='accepted'" 1
check_count 'destination snapshot preservation' "SELECT count(*) FROM mail_destinations WHERE message_id IN ('90000000-0000-4000-8000-000000000020','90000000-0000-4000-8000-000000000021')" 2
check_count 'in-flight attempt classification' "SELECT count(*) FROM mail_attempts WHERE id='90000000-0000-4000-8000-000000000030' AND status='unknown'" 1
check_count 'accepted attempt preservation' "SELECT count(*) FROM mail_attempts WHERE id='90000000-0000-4000-8000-000000000031' AND status='accepted'" 1
check_count 'conservative reservation' "SELECT count(*) FROM mail_reservations WHERE id='90000000-0000-4000-8000-000000000040' AND state='uncertain'" 1
check_count 'consumed quota preservation' "SELECT count(*) FROM mail_reservations WHERE id='90000000-0000-4000-8000-000000000041' AND state='consumed'" 1
check_count 'delivery event preservation' "SELECT count(*) FROM mail_delivery_events WHERE id='90000000-0000-4000-8000-000000000050'" 1
check_count 'local mail budget preservation' 'SELECT daily_limit FROM mail_policy WHERE id=1' 300
check_count 'pending reminder cancellation' "SELECT count(*) FROM mail_reminder_jobs WHERE id='90000000-0000-4000-8000-000000000060' AND status='cancelled' AND lease_until IS NULL" 1
check_count 'ticket, assignee, event, review and reviewer grant preservation' "SELECT (SELECT count(*) FROM tickets WHERE id='90000000-0000-4000-8000-000000000070')+(SELECT count(*) FROM ticket_assignees WHERE ticket_id='90000000-0000-4000-8000-000000000070')+(SELECT count(*) FROM ticket_events WHERE id='90000000-0000-4000-8000-000000000071')+(SELECT count(*) FROM ticket_reviews WHERE ticket_id='90000000-0000-4000-8000-000000000070')+(SELECT count(*) FROM area_reviewers WHERE area_id='60000000-0000-4000-8000-000000000001' AND user_id='00000000-0000-4000-8000-000000000003')" 5
check_count 'document and view preservation' "SELECT (SELECT count(*) FROM documents WHERE id='90000000-0000-4000-8000-000000000072' AND title='restore-document' AND body='restore body')+(SELECT count(*) FROM document_views WHERE document_id='90000000-0000-4000-8000-000000000072' AND user_id='00000000-0000-4000-8000-000000000003')" 2

# Production uploads live in a versioned S3 bucket that backup.sh does not copy. An overwritten or
# deleted object must come back byte-identical from its earlier version (S3Mock implements versioning).
dc run -d --name "$s3mock" --network "$network" -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=drill \
  adobe/s3mock:4.11.0 >/dev/null
aws_s3() {
  dc run --rm -i --network "$network" -e AWS_ACCESS_KEY_ID=drill -e AWS_SECRET_ACCESS_KEY=drill \
    -e AWS_DEFAULT_REGION=eu-central-3 amazon/aws-cli:2.43.3 --endpoint-url "http://$s3mock:9090" "$@"
}
sha_of() { dc run --rm -i alpine:3.22 sha256sum | awk '{print $1}'; }
for attempt in $(seq 1 60); do
  if aws_s3 s3api head-bucket --bucket drill </dev/null >/dev/null 2>&1; then break; fi
  if [[ "$attempt" == 60 ]]; then echo 'S3Mock did not become ready' >&2; exit 1; fi
  sleep 1
done
aws_s3 s3api put-bucket-versioning --bucket drill --versioning-configuration Status=Enabled </dev/null
s3_hash=$(printf 'upload original\n' | sha_of)
printf 'upload original\n' | aws_s3 s3 cp - s3://drill/upload.original >/dev/null
printf 'upload overwritten\n' | aws_s3 s3 cp - s3://drill/upload.original >/dev/null
aws_s3 s3 rm s3://drill/upload.original </dev/null >/dev/null
if aws_s3 s3 cp s3://drill/upload.original - </dev/null >/dev/null 2>&1; then
  echo 'Deleted S3 object is still readable' >&2
  exit 1
fi
# Oldest version = the original upload. Restore it through a scratch key: S3Mock updates a same-key
# version copy in place instead of creating a new version, and the scratch copy works on real S3 too.
version=$(aws_s3 s3api list-object-versions --bucket drill --prefix upload.original \
  --query 'sort_by(Versions,&LastModified)[0].VersionId' --output text </dev/null | tr -d '\r')
aws_s3 s3api copy-object --bucket drill --key upload.scratch \
  --copy-source "drill/upload.original?versionId=$version" </dev/null >/dev/null
aws_s3 s3api copy-object --bucket drill --key upload.original \
  --copy-source drill/upload.scratch </dev/null >/dev/null
s3_restored=$(aws_s3 s3 cp s3://drill/upload.original - </dev/null | sha_of)
if [[ "$s3_restored" != "$s3_hash" ]]; then
  echo 'Restored S3 object version does not match the original upload' >&2
  exit 1
fi

# With S3_BUCKET set backup.sh must skip the upload copy and the snapshot must still restore.
dc run --rm --network "$network" -v "$uploads_volume:/uploads:ro" \
  -v "$repo_volume:/repo" -v "$status_volume:/status" \
  -e PGHOST="$pg" -e PGPORT=5432 -e PGDATABASE=portal -e PGUSER=portal \
  -e PGPASSWORD=recovery-only -e PGSSLMODE=disable \
  -e RESTIC_REPOSITORY=/repo -e RESTIC_PASSWORD=recovery-drill-only \
  -e BACKUP_HEARTBEAT_URL=file:///etc/hostname -e BACKUP_STATUS_FILE=/status/status.json \
  -e UPLOAD_DIR=/uploads -e BACKUP_ONCE=1 -e APP_VERSION=recovery-drill -e S3_BUCKET=drill \
  "$backup_image"
s3_snapshot=$(dc run --rm --network "$network" -v "$repo_volume:/repo" \
  -e RESTIC_REPOSITORY=/repo -e RESTIC_PASSWORD=recovery-drill-only \
  --entrypoint restic "$backup_image" snapshots --json --latest 1 \
  | sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([a-f0-9]*\)".*/\1/p' | head -n 1)
if [[ -z "$s3_snapshot" || "$s3_snapshot" == "$snapshot" ]]; then echo 'S3-mode backup created no new snapshot' >&2; exit 1; fi
dc exec "$pg" createdb -U portal portal_restore_s3
s3_restore_env=("${restore_env[@]}" -e RESTORE_SNAPSHOT="$s3_snapshot")
s3_restore_log="$(dc run --rm "${s3_restore_env[@]}" -e RESTORE_DATABASE_URL="postgres://portal:recovery-only@${pg}:5432/portal_restore_s3?sslmode=disable" \
  -e RESTORE_UPLOAD_DIR=/restore-target-s3 --entrypoint /usr/local/bin/restore.sh "$backup_image")" \
  || { echo "$s3_restore_log" >&2; echo 'S3-mode snapshot did not restore' >&2; exit 1; }
grep -q '^Restore complete' <<<"$s3_restore_log" || { echo "$s3_restore_log" >&2; echo 'S3-mode snapshot did not restore' >&2; exit 1; }
if [[ "$(dc exec "$pg" psql -X -qAt -U portal -d portal_restore_s3 -c 'SELECT count(*) FROM attachments')" == 0 ]]; then
  echo 'S3-mode snapshot lost database content' >&2; exit 1
fi

echo "Recovery drill passed for snapshot $snapshot (migrations, seed data, ballots, attachments, credential revocation, mail audit/quota recovery and S3 version restore verified)."
