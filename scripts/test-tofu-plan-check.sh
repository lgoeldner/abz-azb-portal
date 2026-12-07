#!/usr/bin/env bash
# Invariants of tofu-plan-check.sh: only deletes of the expiring IONOS resource types pass, nothing else is applied.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
fail() { echo "FAIL: $*" >&2; exit 1; }
fx=testdata/tofu-plan-check

passes() { bash ./tofu-plan-check.sh "$fx/$1.json" >/dev/null 2>&1 || fail "$1 should pass"; }
rejects() { if bash ./tofu-plan-check.sh "$fx/$1.json" >/dev/null 2>&1; then fail "$1 should be rejected"; fi; }

passes ok-deletes
passes ok-ignores-noop-read
for f in bucket-delete create update replace replace-create-first only-noop empty; do rejects "$f"; done
if bash ./tofu-plan-check.sh >/dev/null 2>&1; then fail 'missing argument accepted'; fi
if bash ./tofu-plan-check.sh "$fx/missing.json" >/dev/null 2>&1; then fail 'missing file accepted'; fi
out=$(bash ./tofu-plan-check.sh "$fx/bucket-delete.json" 2>&1 || :)
case $out in *ionoscloud_s3_bucket.backup*) ;; *) fail "offending change not printed: $out" ;; esac
echo ok
