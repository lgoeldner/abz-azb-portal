# AbiZeitBetrug

AbiZeitBetrug helps LMGU's class of 2027 put together its yearbook (*Abizeitung*). Students contribute photos, quotes and articles through a private German-language portal. They can also vote in class polls. The editorial team can ask authors for corrections, track revisions and export the final copy with the original photos for page layout.

Students can see only their own submissions. Editors can read across categories and make changes only in the ones they manage. The demo uses fictional student data.

## Tech stack

| Area | Technologies |
| --- | --- |
| [Frontend](deployables/portal/web) | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, Base UI |
| [API](deployables/portal/server) | Go (`net/http`), pgx, OpenAPI |
| Data | PostgreSQL 18, SQL migrations, S3-compatible object storage |
| [Authentication](deployables/auth) | Node.js, Better Auth, email magic links, WebAuthn passkeys, optional Google sign-in |
| Infrastructure | OpenTofu, Ansible, IONOS Cloud, Docker Compose, Caddy, restic |
| CI/CD | GitHub Actions, GitHub Container Registry (GHCR), Playwright, Vitest, Go race detector |

## Infrastructure and deployment

[OpenTofu](ops/tofu/README.md) provisions the production server on IONOS Cloud, configures the firewall and DNS, and creates separate buckets for production uploads, test uploads and backups. [Ansible](ops/ansible/README.md) reads the server address and storage credentials from OpenTofu's outputs, configures the host and starts the Compose stack.

### Pull request previews

Reviewers can open a password-protected copy of the portal directly from an eligible pull request. The [preview workflow](.github/workflows/preview.yaml) builds images tagged with the commit SHA. Each new commit gets a fresh PostgreSQL database with sample submissions, polls and photos, so reviewers can try changes without access to student data.

The test server runs up to three previews at once. Each has CPU and memory limits and no outbound internet access. A [sync script](ops/ansible/roles/test_host/files/preview-sync.sh) removes previews when the PR closes or ten days after the last deployment. Forks, drafts, bot PRs and changes to Ansible configuration are excluded.

### Test and production

- A push to `dev` triggers an [image build](.github/workflows/images.yaml). After it succeeds, a signed webhook tells a Fedora home server to pull the images from GHCR. Caddy on an Oracle Cloud VM routes test and preview traffic through reverse SSH tunnels, so the home router needs no port forwarding.
- A release from `dev` to `main` deploys the images for that exact commit to IONOS. GitHub Actions waits for `/readyz` to confirm the portal is ready.

## Application architecture

```mermaid
flowchart LR
    B["Browser<br/>React SPA"] -->|HTTPS| C[Caddy]
    C --> P["Go server<br/>API + static frontend"]
    P -->|login, sessions| A["Auth service<br/>Node, Better Auth"]
    P --> DB[(PostgreSQL)]
    A --> DB
    P --> F[("Uploads<br/>disk or S3")]
    P --> M["Brevo<br/>email"]
    A -->|login mail| P
    R[Reminder worker] --> DB
    R --> M
    K["Backup sidecar<br/>Restic"] -.-> DB
    K -.->|disk only| F
```

### How the portal handles edits and votes

In a class poll, two students might nominate the same duo in opposite orders. The [Go voting code](deployables/portal/server/internal/portal/polls.go) treats both nominations as votes for the same pair. Each voter counts once per pair. [Integration tests](deployables/portal/server/internal/portal/duo_polls_test.go) verify that erasing one classmate's data removes the entire pair from the results and lets affected voters choose again.

Editors can track assignments on a Kanban board and write shared Markdown documents when the project workspace is enabled. If two editors change the same document, the server rejects the stale save. The [editor](deployables/portal/web/src/Documents.tsx) lets the second writer keep their version or load the newer one.

### Verification and recovery

A generator reads the Go routes and types to produce the [OpenAPI spec](docs/openapi.json). The frontend gets its TypeScript types from that spec. CI rejects stale generated files, and an [access test](deployables/portal/server/internal/portal/access_matrix_test.go) checks every API route for session, admission, CSRF and role requirements.

[CI](.github/workflows/ci.yaml) runs Go tests against PostgreSQL with the race detector enabled, Vitest component tests and Playwright browser tests. A separate [recovery drill](scripts/test-recovery.sh) backs up and restores data in disposable containers. In production, restic backs up PostgreSQL and bucket versioning preserves earlier copies of uploaded files.

## Run locally

With Docker Compose and Make installed, run `make dev` and open <https://localhost>.

```sh
make dev    # build and start the stack with demo data and a mock login
make down   # stop it, keeping data
```

Expect a browser warning for the locally issued certificate. `make dev:auth` swaps the mock login for the real auth service and needs Brevo credentials in `.env.dev`.

```sh
make check                      # fast: portal Go tests, web typecheck/tests, contract, repo map
make check-all                  # everything = check-contract check-server check-web check-auth check-ops
bash scripts/test-recovery.sh   # backup/restore drill
```

Database tests are skipped unless `TEST_DATABASE_URL` is set. Point it only at a **disposable** PostgreSQL database.

## Further reading

- [Repository map](docs/repo-map.md)
- [API contract and permissions](docs/implementation-contract.md) and [OpenAPI spec](docs/openapi.json)
- [UI style guide](docs/style-guide.md)
- [Authentication and email operations](docs/auth-email-operations.md)
- [Backup, restore and deployment](ops/README.md) and [Ansible setup](ops/ansible/README.md)
