COMPOSE := docker compose
DEV_COMPOSE := docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml

.PHONY: env doctor dev dev\:auth allowlist dev\:frontend dev\:backend down check check-all check-contract check-server check-web check-auth check-ops audit backup restore migrate

dev:
	bash scripts/dev.sh

env:
	bash scripts/env.sh

doctor dev dev\:auth dev\:frontend dev\:backend down: env

doctor:
	bash scripts/doctor.sh

dev\:auth:
	DEV_AUTH=real bash scripts/dev.sh

# Allowlist: add or update logins from a private CSV (default roster.csv, gitignored). Dry run unless APPLY=1.
# Columns: id,email,name,role,status. See docs/auth-email-operations.md.
allowlist:
	MAIL_FROM=$${MAIL_FROM:-unused@example.test} BREVO_TRACKING_DISABLED=true $(DEV_COMPOSE) -f compose.dev.real-auth.yaml run --rm --no-deps -v "$(abspath $(or $(FILE),roster.csv))":/run/roster.csv:ro portal users import --file /run/roster.csv --allow-elevated $(if $(APPLY),--apply,--dry-run)

dev\:frontend:
	bash scripts/dev-frontend.sh

dev\:backend:
	bash scripts/dev-backend.sh

down:
	$(DEV_COMPOSE) -f compose.dev.real-auth.yaml --profile production down

SHELL_FILES := scripts/*.sh deployables/backup/*.sh deployables/portal/entrypoint.sh ops/ansible/roles/test_host/files/preview-sync.sh
# The linter is built with go.mod's Go, matching CI.
GOLANGCI := go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.15.0 run ./...

# Fast default for everyday portal changes.
check: check-contract
	cd deployables/portal/server && go test ./...
	cd deployables/portal/web && { test -d node_modules || npm ci; } && npm run typecheck && npm test

# Everything; before releases.
check-all: check-contract check-server check-web check-auth check-ops

# Generated API contract and repo-map paths.
check-contract:
	node scripts/check-contract.mjs
	bash scripts/check-repo-map.sh

check-server:
	cd deployables/portal/server && go test -race ./... && go vet ./... && $(GOLANGCI)

check-web:
	cd deployables/portal/web && npm ci && npm run typecheck && npm test && npm run build && npm run lint

check-auth:
	cd deployables/auth-mock && go test -race ./... && go vet ./... && $(GOLANGCI)
	cd deployables/auth && npm ci && npm run check

# Shell scripts, preview and backup/restore safety.
check-ops:
	bash -n $(SHELL_FILES)
	shellcheck -S warning $(SHELL_FILES)
	bash scripts/test-preview-slug.sh
	bash scripts/test-preview-paths.sh
	bash scripts/test-preview-cleanup.sh
	bash deployables/backup/test-backup-lock.sh
	bash deployables/backup/test-restore-safety.sh

audit:
	cd deployables/portal/server && go run golang.org/x/vuln/cmd/govulncheck@latest ./...
	cd deployables/auth-mock && go run golang.org/x/vuln/cmd/govulncheck@latest ./...
	cd deployables/auth && npm audit --omit=dev --audit-level=high
	cd deployables/portal/web && npm audit --audit-level=high

migrate:
	$(COMPOSE) run --rm --no-deps portal migrate

backup:
	$(COMPOSE) --profile production run --rm --no-deps -e BACKUP_ONCE=1 backup

restore:
	@test -n "$(RESTORE_SNAPSHOT)" -a -n "$(RESTORE_DATABASE_URL)" -a -n "$(RESTORE_UPLOAD_DIR)" -a -n "$(RESTORE_ACK)" || (echo 'Set RESTORE_SNAPSHOT, RESTORE_DATABASE_URL, RESTORE_UPLOAD_DIR and RESTORE_ACK explicitly' >&2; exit 2)
	@case "$(RESTORE_UPLOAD_DIR)" in /*) ;; *) echo 'RESTORE_UPLOAD_DIR must be absolute' >&2; exit 2 ;; esac
	@test "$(RESTORE_UPLOAD_DIR)" != / && test -d "$(RESTORE_UPLOAD_DIR)" || (echo 'Create an explicit restore directory first' >&2; exit 2)
	$(COMPOSE) --profile production run --rm --no-deps --user 0:0 --entrypoint /bin/bash --volume "$(RESTORE_UPLOAD_DIR):/restore-target" -e RESTORE_SNAPSHOT -e RESTORE_DATABASE_URL -e RESTORE_ACK -e RESTORE_UPLOAD_DIR=/restore-target backup /usr/local/bin/restore.sh

hooks:
	git config core.hooksPath .githooks
