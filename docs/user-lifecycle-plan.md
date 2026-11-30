# User lifecycle plan

Status: implemented, 30 November 2026 (migration `022_user_lifecycle.sql`). Source: owner state diagram (Obsidian note "20261130 Abizeitung User rollen").

## States

```
[*] --(portal_provision_user)--> commissioned --(admin: Freischalten)--> active
commissioned --(admin: Löschen)--> deleted
active --(admin: Sperren)--> disabled --(admin: Wieder freigeben)--> active
disabled --(admin: Löschen)--> deleted
any but deleted --(CLI portal erase, GDPR)--> deleted
```

| status | meaning | login | candidate in person polls | vote / submit / read |
|---|---|---|---|---|
| commissioned | provisioned silently, no mail | no | yes (if cohort_member) | no |
| active | student, manager or admin; at least one usable admin | yes | yes (if cohort_member) | per role |
| disabled | banned by an admin | yes, sees appeal screen only | yes (if cohort_member) | no |
| deleted | tombstone `Gelöschte Person #NNN` | no | existing options stay, relabelled | no |

Invite mail is sent only on commissioned → active, never on disabled → active.

Appeal address on the disabled screen: `info@abizeitbetrug.de` when `ENV_LABEL=prod`, otherwise `test@abizeitbetrug.de`.

## Data model

- `users.status text NOT NULL DEFAULT 'active' CHECK (status IN ('commissioned','active','disabled','deleted'))` is the single source of truth. Text with a CHECK, like `role` and every other status column; no native enum type.
- `admitted` = `status='active'` and `login_enabled` = `status IN ('active','disabled')` become `GENERATED ALWAYS AS (...) STORED`. Readers stay unchanged; writers must set `status` (writing a generated column errors).
- `erased_at` stays; `CHECK ((status='deleted') = (erased_at IS NOT NULL))`.
- Transition trigger allows only commissioned→active, active→disabled, disabled→active, commissioned→deleted, disabled→deleted. active→deleted only inside the GDPR erase (transaction-local setting `portal.gdpr_erase=on`).
- Generated columns are not readable in BEFORE triggers, so the last-usable-admin guard and the session revocation trigger are rewritten on `status`.
- `users.deleted_no integer UNIQUE` from sequence `user_deleted_no_seq`; tombstone name `Gelöschte Person #` + zero-padded 3 digits. Existing tombstones are backfilled.
- `deleted_users(user_id uuid PRIMARY KEY, name text, login_email text, role text, deleted_at timestamptz, deleted_by uuid)`: recovery record written by the web delete. No API reads it. The GDPR erase deletes the row.

## Deletion levels

1. **Web delete (`DELETE /api/v1/admin/users/{id}`)**, allowed from commissioned and disabled, recoverable:
   - writes `deleted_users`;
   - deletes the person's own submissions, revisions, attachments (files after commit), corrections, own ballots and ballot history, sessions, credentials, passkeys, consents, reminder jobs, reviewer grants, document views;
   - keeps poll options about the person and other people's votes for them; options show the tombstone name;
   - backup lock taken non-blocking: 409 "Sicherung läuft" while a backup runs.
   Active users get 409: disable first. The last usable admin cannot be removed.
2. **CLI `portal erase --id <uuid> [--apply]`** (GDPR): additionally deletes options and votes about the person and the `deleted_users` row. Works on any state, including already web-deleted users.

## Work split

| Worker | Owns |
|---|---|
| backend (Go + SQL) | `migrations/022_user_lifecycle.sql`, `internal/portal/*.go` and tests, `auth-mock/users.yaml`, regenerated `docs/openapi.json` + `web/src/generated/api.d.ts`, `docs/implementation-contract.md` |
| auth service | `deployables/auth/auth-config.mjs` and its tests: login and login mail require `login_enabled` only; Google binding keeps `admitted` |
| web | `web/src/App.tsx`, `admin.tsx`, `BallotForm.tsx`, `AreasAdmin.tsx` and tests: disabled screen with mailto, People filters Vorbereitet / Aktiv / Gesperrt, actions Freischalten / Sperren / Wieder freigeben / Löschen |

API contract: `User.status` replaces `User.admitted`; `UserEdit.status` replaces `UserEdit.admitted`; `GET /me` gains `contact_email`. Provisioning CSV uses a `status` column instead of `admitted`/`login_enabled`.

## Behaviour changes for operators

- Migration 022 turns every user who was not admitted with login (pending, or blocked via `portal users disable`) into commissioned. They cannot log in until an admin clicks Freischalten, which sends the invite.
- `portal users disable` now means status disabled and only works on active users.
- A provisioning CSV row with a forbidden transition (e.g. active → commissioned) rolls the whole import back.
- Disabling ends the person's sessions; they sign in again to see the appeal screen. Every non-active logged-in user sees that screen.
- Tombstone numbers can have gaps (dry runs and failed erasures consume sequence values).
- Delete preview route: `GET /api/v1/admin/users/{id}/deletion` → `{submissions, files, ballots}`.
- Existing databases keep their seed rows: the fixture Pat stays `cohort_member=false` there until set by hand.

## Invariant tests

- DB rejects forbidden transitions and direct writes to `admitted`/`login_enabled`.
- Migration maps every old flag combination (erased → deleted, admitted+login_enabled → active, else commissioned).
- Commissioned person is a person-poll candidate but cannot log in or vote.
- Disabled person logs in, gets 403 on everything except `/me` and logout, and `/me` carries the environment's contact address.
- Web delete keeps votes for the person (closed results unchanged), removes their own ballots and submissions, keeps the name only in `deleted_users`, never exposes it via the API.
- CLI erase removes options, votes about the person and the `deleted_users` row.
- Active cannot be web-deleted; last usable admin guard holds; invite only on commissioned → active.
