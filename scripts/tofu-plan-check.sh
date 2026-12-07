#!/usr/bin/env bash
# Gate for the expiry workflow: a `tofu show -json` plan may only delete the expiring IONOS resources.
# Any other change (create, update, replace, other resource type) or a plan without deletes fails.
set -euo pipefail
plan=${1:?usage: tofu-plan-check.sh <plan.json>}

allowed='["ionoscloud_cube_server","ionoscloud_datacenter","ionoscloud_lan","ionoscloud_firewall","ionoscloud_dns_zone","ionoscloud_dns_record"]'
changes='[(.resource_changes // [])[] | select(.change.actions != ["no-op"] and .change.actions != ["read"])]'

bad=$(jq -r --argjson allowed "$allowed" "$changes"' | .[]
  | select(.change.actions != ["delete"] or ([.type] | inside($allowed) | not))
  | "  \(.address) \(.change.actions | join(","))"' "$plan")
if [ -n "$bad" ]; then
  echo "plan has changes outside the expiry allowlist:" >&2
  echo "$bad" >&2
  exit 1
fi
deletes=$(jq "$changes | length" "$plan")
if [ "$deletes" -eq 0 ]; then
  echo "plan has no deletes, nothing to expire" >&2
  exit 1
fi
echo "plan ok: $deletes allowed deletes, nothing else"
