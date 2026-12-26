# Authentication and email operations

## Runtime and one user directory

Production uses the Node Better Auth service and Brevo. The portal forwards same-origin login requests and asks the private service to validate sessions; Go reloads permissions from PostgreSQL on each application request. `users.id` remains the permanent UUID. Auth credential tables reference it; there is no second roster to maintain.

Copy `.env.example` into a private runtime environment and set the HTTPS public URL, database password, SESSION_SECRET, AUTH_SERVICE_SECRET and BETTER_AUTH_SECRET to independent random secrets. Keep those values outside Git and logs. `AUTH_MODE=better_auth` with AUTH_INTERNAL_URL selects the dependency; no outage or stopped container enables mock login. Production rejects mock and capture. `make dev` uses the Node development picker and synthetic addresses from the same seeded development users; it needs no YAML changes. The old Go OIDC mock remains an isolated protocol test fixture.

Caddy blocks `/internal/*` and overwrites a private proxy token; Go uses it to trust Caddy's sanitized client IP and strips it before forwarding to auth. Standalone Go also supports an explicit TRUSTED_PROXY_CIDRS allowlist. Leave that allowlist empty unless another trusted proxy overwrites forwarded headers. Do not expose Go or the auth service directly to the internet; publish only Caddy. Internal session and mail endpoints require AUTH_SERVICE_SECRET. Never log headers, request bodies or auth URLs.

The server performs migrations before serving. For an existing OIDC deployment, apply the schema, review the existing UUID/email mapping and provision the first usable admin before switching modes. The old subject column and explicit `AUTH_MODE=oidc` consumer are retained for a tested real-provider rollback. A mode change revokes both legacy and dependency sessions and outstanding verifications under the shared database lock. Use a coordinated restart, not mixed auth configurations. Logout through the portal remains CSRF protected.

## Real login in development

`make dev:auth` layers `compose.dev.real-auth.yaml` over the dev stack. The same `auth` service runs the production image in `better_auth` mode instead of the mock picker, and the portal sends through Brevo. Plain `make dev` returns to the mock. Either switch is an auth-mode cutover: it revokes existing sessions and verifications but keeps passkeys, because the mock has none. Never change `AUTH_MODE` on a production deployment. Put these in `.env.dev` first: `BREVO_API_KEY`, `MAIL_FROM` (a sender verified in Brevo; without a domain use a single verified sender address, which may land in spam), `BREVO_TRACKING_DISABLED=true` after disabling tracking in Brevo. `MAIL_FROM` needs a display name (`AbiZeitBetrug <you@example.org>`); Brevo rejects an empty sender name.

**Allowlist:** only provisioned users with `login_enabled` (status active or disabled) can request a link; a disabled user then sees only the appeal screen; unlisted addresses get the same response and no mail. Edit the list with `make allowlist FILE=roster.csv` (dry run; add `APPLY=1` to write), with the CLI/SQL below, or in the admin UI. `roster*.csv` is gitignored; never commit a real roster. Seeded dev users have synthetic addresses.

## Provision users without a GUI

The existing portal image contains the CLI. It requires DATABASE_URL; maintenance commands do not require working mail/auth credentials. Never run `seed` against production.

CSV example (private file, never commit a real roster):

```csv
id,email,name,role,status,gender
,student@example.org,Example Student,student,active,w
```

For an existing person, put their existing UUID in `id`. An omitted UUID matches an existing normalized email or creates a new person. Never infer an existing identity from a display name. Keep an explicit reviewed UUID mapping during migration.

```sh
docker compose run --rm --no-deps -v /absolute/private/roster.csv:/run/roster.csv:ro portal users import --file /run/roster.csv --dry-run
docker compose run --rm --no-deps -v /absolute/private/roster.csv:/run/roster.csv:ro portal users import --file /run/roster.csv --apply
```

Imports are transactional and idempotent. A committed `--apply` also emails an invite to each user who newly becomes active from commissioned or new; dry runs, re-imports, disabled users released again and plain role changes send nothing. This needs working mail credentials; invite failures are logged and do not undo the import. Direct psql (`portal_provision_user`) sends no mail. Missing people are not deleted. Optional `gender` is `m` or `w`; new records without it stay unknown. Empty optional role/status/gender cells preserve existing values; new records default to student and status `commissioned` (provisioned silently, no login, already a person-poll candidate). Every non-deleted user belongs to the Jahrgang; a `cohort_member` column is rejected as unknown. `status` is `commissioned`, `active` or `disabled`; the lifecycle trigger rejects other changes (for example active back to commissioned) and the whole import rolls back. Deleting is not a CSV status. Add `--allow-elevated` for explicitly assigned manager/admin roles. The first admin needs role=admin and status=active with an address they control. Imports do not send invitations. Output contains only counts and UUIDs.

```sh
portal users set-email --id USER_UUID --email corrected@example.org --dry-run
portal users set-email --id USER_UUID --email corrected@example.org --apply
portal users disable --id USER_UUID --apply
portal users revoke-sessions --id USER_UUID --apply
```

Without `--apply`, these commands roll back. Supported changes preserve the last usable (active) admin. `users disable` sets status disabled (from active only). An email change clears mailbox verification, revokes sessions/old links, and quarantines the retired address for 20 minutes before another UUID may use it. Magic links expire after 15 minutes. Confirmation and supported identity mutations share a database lock, so a completed email change cannot leave a concurrent old-proof session active.

From a trusted psql connection (local socket or SSH tunnel), use the same functions:

```sql
SELECT portal_provision_user(NULL, 'student@example.org', 'Example Student', 'student', 'active', 'w');  -- arguments: id, email, name, role, status (commissioned|active|disabled; NULL keeps or defaults to commissioned), gender (m|w; NULL keeps)
SELECT portal_set_user_email('USER_UUID'::uuid, 'corrected@example.org');
SELECT portal_disable_user('USER_UUID'::uuid);  -- status disabled; the person can still sign in but sees only the appeal screen
```

Use BEGIN/ROLLBACK for a SQL dry-run and COMMIT only after reviewing the result. The database owner can bypass supported management safeguards with raw writes; use the functions for normal administration. Operator actions have an ID-only audit ledger separate from student activity.

## Brevo setup and sending safety

Verify the sending domain and sender in Brevo, configure DKIM/SPF/DMARC and a monitored reply address, and set BREVO_API_KEY, MAIL_FROM and MAIL_REPLY_TO. Disable open and click tracking in the Brevo account before setting `BREVO_TRACKING_DISABLED=true`. This attests an account setting; the consent flag on a message is not a substitute. Real delivery refuses to start without the attestation and valid configuration.

Default local ceilings are 300 messages/day, 150 reminders/day, and 150 protected login messages. MAIL_DAILY_LIMIT, REMINDER_DAILY_LIMIT and MAIL_LOGIN_RESERVE are deployment safety ceilings; change these only after confirming the actual provider plan. The admin page cannot buy or increase Brevo quota. Login and reminders use the same sender and persisted atomic quota reservations.

At **Verwaltung → E-Mail**, admitted admins can inspect local usage/reservations, observed Brevo credits, worker status and the delivery audit with full recipient addresses. Provider credits are distinct from portal counts and may be unavailable/stale; no daily reset countdown is invented from unspecified provider data. Manual sending or other apps on a shared Brevo account can consume allowance, so prefer a dedicated account.

Admins can lower budgets, protect login capacity, pause reminders, refresh provider state and preview eligible reminder counts. An explicit pause-all setting stops login email too. Policy changes never reset usage or erase history. The audit distinguishes queued, provider-accepted, delivered, deferred, bounced, failed, suppressed, cancelled and uncertain messages. It stores metadata and an isolated recipient snapshot, not message bodies, login links, cookies or provider preview URLs. Metadata is pruned after 90 days. Reconciliation is paginated and reports incomplete provider retrieval as a failure. Hard bounces/complaints suppress reminders to that address across collections; correcting the address does not inherit the old-address suppression.

`MAIL_PROVIDER=capture` is development-only. It records delivery metadata without calling Brevo or persisting the credential-bearing email body. Real mailbox delivery cannot be validated without a verified sender and credentials; test one controlled address before importing the full roster.

## Deadline reminders

Ticket mails run inside the portal process when PROJECT_MANAGEMENT is on; they do not need REMINDERS_ENABLED or the reminders worker. "Pause reminders" stops them. A restore marks pending ticket mails as handled.

Reminders start disabled. Only open bounded collections explicitly opted in and eligible active users with a configured address are considered. Users can opt out under **E-Mail-Erinnerungen** in their account sidebar; this leaves login mail available. Collection policy can be configured through the CLI:

```sh
portal reminders --category COLLECTION_UUID --enabled=true
portal reminders --category COLLECTION_UUID --enabled=true --apply
portal reminders --dry-run
portal reminders --once
# Hourly worker, opt-in Compose profile:
docker compose --profile reminders up -d reminders
```

Set REMINDERS_ENABLED=true only after reviewing the preview. The worker scans at 72/24 hours before a deadline, skips completed current work, rechecks immediately before sending, and deduplicates/cools down across retries and deadline edits. It checks only current-ballot existence, never named choices. Non-withdrawn pending/rejected submissions count as filled. Repeatable/ongoing/hidden/expired collections do not generate automatic reminders. Nothing closes implicitly in June 2027.

Ordinary portal links in reminders require sign-in; no login credential, contribution text, photos or choice data goes to the mail provider. Provider acceptance is not delivery. Ambiguous network failures retain conservative quota reservations; delivery is at-least-once, not a promise of exactly-once inbox delivery.

## Validation, recovery and optional login methods

Run `make check` with TEST_DATABASE_URL pointing only at a disposable PostgreSQL database. Set TEST_DATABASE_DISPOSABLE=YES to opt into the dependency's isolated-schema integration tests. `scripts/test-recovery.sh` creates its own throwaway database, volumes and recovery repository, verifies the database/files together, and cleans only its resources.

Restore with application/worker access stopped. The restore command revokes legacy/dependency sessions and verifications, cancels pending reminder work, marks interrupted sends uncertain and preserves delivery audit plus conservative quota reservations before restarting. A restored backup must not resurrect a consumed link or resend an old job. Keep secrets outside recovery volumes and restore the configuration separately.

## Google

- Enabled by setting `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for the auth service (test host: `test_google_client_id` in `group_vars/test/vars.yml`, `vault_test_google_client_secret` in the vault). Both or neither; one alone stops the service at startup.
- In the Google Cloud console (OAuth web client), add the authorized redirect URI `<BETTER_AUTH_URL>/api/auth/callback/google` for every origin, e.g. `https://test.abizeitbetrug.de/api/auth/callback/google`.
- Users link Google under "Einstellungen", section "Google", within 1 hour after logging in; the section then shows the linked Google address. Then the Google button works on the login page. There is no signup and no automatic linking by email.
- A restore, a login email change and an erasure delete Google bindings. Affected users link again after a magic-link login.
- Do not enable automatic registration/linking or a second admin-role system.

## Passkeys

- Users add a passkey under "Einstellungen", section "Passkeys", within 1 hour after logging in. After that they log in again first. They sign in later with "Mit Passkey anmelden" on the login page.
- The magic link stays as recovery. A passkey combined with email recovery is not phishing-resistant.
- The RP ID is the hostname of `BETTER_AUTH_URL`. Changing the production domain invalidates all passkeys. Users then log in by magic link and enroll again.
- A restore, a login email change and an erasure delete passkeys. Affected users enroll again after a magic-link login.
- The development mock is only an account picker and has no passkeys; switching between `make dev` and `make dev:auth` keeps passkeys.
