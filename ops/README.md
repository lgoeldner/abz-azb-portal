# Deployment, backup and restore

Edge proxy and test server are provisioned with Ansible: see [ansible/README.md](ansible/README.md).

## Production on IONOS

Prod runs on an IONOS Cube XS in Frankfurt, created by OpenTofu in [tofu/](tofu/README.md). The same module owns the DNS zone `abizeitbetrug.de` (IONOS Cloud DNS) and three private buckets: `abizeitbetrug-prod` (uploads, versioned), `abizeitbetrug-test` (test server uploads) and `abizeitbetrug-backup` (restic DB dumps). Each bucket has its own user and key. Apex and `www` point at the Cube; `test` and `*.test` point at the OCI edge, which serves test only.

Billing stops by itself. `ops/tofu/expiry.auto.tfvars` sets `server_expires_on = "2027-07-26"` and `dns_expires_on = "2027-08-26"`. The daily `infra-expiry` workflow fails every day from 14 days before a date, as a reminder. After the server date it runs a final backup (`BACKUP_ONCE=1`), then deletes the Cube, datacenter, LAN and firewall; after the DNS date it deletes the zone. Buckets, users and keys stay. To extend, change the date and run `tofu apply`. Recreating after expiry gives an empty Cube: deploy with the steps below, then restore from the backup bucket (see Restore drill).

On the Cube the deployment lives in `/opt/abizeitbetrug`, run by user `deploy`. Set `S3_*` for the prod bucket and `RESTIC_REPOSITORY=s3:https://s3.eu-central-3.ionoscloud.com/abizeitbetrug-backup` with the backup bucket's key in `.env`.

Prod is deployed from `main` only. Every push to `main` runs the `Images` workflow; its `deploy-prod` job (GitHub environment `production`, restricted to `main`) copies `compose.yaml` and the Caddyfile to `/opt/abizeitbetrug`, sets `APP_VERSION` in `.env` to the commit SHA, pulls those images, restarts the stack (the portal entrypoint migrates) and waits for `https://abizeitbetrug.de/readyz`. `.env` and `legal/` stay on the host and are set up once by hand (steps below, with `IMAGE_PREFIX=ghcr.io/lgoeldner/`). The job needs secret `PROD_SSH_KEY` (its public key in the `deploy` user's authorized_keys) and variables `PROD_SSH_HOST` and `PROD_SSH_KNOWN_HOSTS` (`ssh-keyscan <host>`). With `PROD_SSH_HOST` unset the job is skipped: leave it empty until the first manual deploy, and clear it when the Cube expires. Roll back by reverting on `main`.

Production runs PostgreSQL 18, the Go server with embedded React assets, Caddy, and a Restic backup sidecar. Only Caddy publishes ports 80 and 443. PostgreSQL is on a private network; the application and backup worker also have outbound access for OIDC and independent backup storage. Uploads and database data use separate Docker volumes.

1. Point the public DNS name at the VPS, copy `.env.example` to `.env`, and set real secrets, OIDC values, the public host, and independent backup storage credentials. Configure the OIDC provider callback at `https://<PUBLIC_HOST>/auth/callback`.
2. Build both images with `docker compose --profile production build`, then start the database with `docker compose up -d db`. Initialize a new backup repository once using `docker compose --profile production run --rm --no-deps --entrypoint restic backup init`. For an existing repository, use `snapshots` instead of `init` to verify access.
3. Run schema changes as a one-off command: `docker compose run --rm --no-deps portal migrate`. Then start the application, proxy, and backup worker with `docker compose --profile production up -d`. Check `https://<PUBLIC_HOST>/healthz` and `/readyz`.
4. Watch `docker compose logs -f portal caddy backup`. Backup status is published only after `pg_dump`, upload copy, Restic backup, repository integrity check, retention, and external heartbeat all succeed. An external heartbeat monitor must alert when no ping arrives for 26 hours. Restic retention keeps 14 daily, 8 weekly, and 12 monthly recovery points.

The backup takes a custom-format PostgreSQL dump before copying uploads. Uploads are immutable and are not physically collected in v1; each database reference therefore points to a file already finalized before the dump. The manifest records the application and migration versions, and the SHA-256 list is stored in the same Restic snapshot. Store Restic credentials and repository outside the VPS and test access to the independent repository periodically.

## Restore drill

Restore only into a disposable PostgreSQL database and a new upload directory. This command drops/recreates objects represented in the dump. Verify the database URL and upload destination before running it:

```sh
export RESTORE_SNAPSHOT='<restic snapshot ID>'
export RESTORE_DATABASE_URL='postgres://portal:...@disposable-host:5432/portal_restore?sslmode=disable'
export RESTORE_UPLOAD_DIR='/srv/portal-restore/uploads'
export RESTORE_ACK=I_CONFIRM_DISPOSABLE_RESTORE
mkdir -p /srv/portal-restore/uploads
make restore
```

The restore script checks that the snapshot contains a database dump, upload tree, manifest, and valid checksums before changing the target. The destination directory must be empty, and the script refuses to restore into a database that already has user tables. It restores upload contents directly into the selected directory, without an extra `uploads/` subdirectory. Then start a separate application instance with the disposable database and restored upload path, check readiness, open representative records and attachments, and verify login and exports. Record the snapshot ID, test date, validation results, and elapsed recovery time. The restore path has not been claimed as tested until this drill is run.

Local development uses any Docker engine via `make doctor` and `make dev`. `make dev` builds and starts the container stack, waits for readiness, then exits; containers keep running until `make down`. The portal is reachable at `PUBLIC_URL` from `.env.dev` (default `https://localhost`, host `PUBLIC_HOST`) with Caddy's internal CA, ports bound to `127.0.0.1:80/443` only. OrbStack users may use `caddy.abizeitung-portal.orb.local` instead. A separate development `frontend` container runs Vite with source bind mounts, so hot reload continues on that URL after startup exits. Caddy proxies frontend/HMR traffic to Vite and API/authentication traffic to Go. Production serves the built frontend from Go without a Vite runtime. A separate YAML-backed mock OIDC provider runs at `http://localhost:9090`, with deterministic fixtures. Optional host development uses `make dev:backend` (Go API at `http://localhost:8080`) and `make dev:frontend` (Vite starting at `http://localhost:5173`, with automatic free-port fallback); both stay in the foreground. The host Go process and portal container share the development database and the `deployables/portal/server/data/uploads` bind mount. The backup service starts only with `BACKUP_DEV=true make dev`, using a restic repository in the `restic_dev` volume (auto `restic init`) and a heartbeat to `http://portal:8080/healthz`; `make down` stops it too. The provider is defined only in `compose.dev.yaml`, reads `deployables/auth-mock/users.yaml` through a read-only mount, and has no database access. `OIDC_BACKCHANNEL_URL` is permitted only in development mock mode; production uses the configured external OIDC provider directly. The Make targets use the current Docker context (override with `DOCKER_CONTEXT`). Production remains Docker Compose on Linux. Never use the development compose file for production.

Go workspace: `go.work` at the repository root joins `deployables/portal/server` and `deployables/auth-mock` for development and tests only (Docker builds set `GOWORK=off`). The portal module does not require the auth-mock module, because only its tests import it through the workspace; `go mod tidy` cannot see that import, so run `GOWORK=off go mod tidy -e` there.

## Better Auth and Brevo

See [auth and email operations](../docs/auth-email-operations.md) for provisioning, sender/tracking verification, quota controls and reminder rollout. Publish only Caddy; internal service paths are blocked there. Restore must run with portal/worker access stopped and revokes sessions/links while preserving uncertain send reservations and delivery audit.

## Legal pages and erasure requests

Put `impressum.html` and `datenschutz.html` into `./legal` next to `compose.yaml` before starting production; the portal refuses to start without them. Handle a deletion request with one command: `docker compose run --rm portal erase --id <user-uuid>` shows what would be removed, adding `--apply` erases it. It waits for a running backup to finish. Backups keep the data until their snapshots expire; see PRIVACY.md.
