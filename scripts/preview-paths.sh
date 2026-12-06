#!/usr/bin/env bash
# Fail closed when a preview change list cannot be verified; block changes under ops/ansible.
set -euo pipefail

unable_to_verify() { exit 2; }

[[ $# -eq 3 ]] || unable_to_verify
compare_url_base=$1
base_sha=$2
head_sha=$3

# Only allow an API prefix ending in /compare or a local file:// prefix for fixtures.
[[ $compare_url_base == https://* || $compare_url_base == file://* ]] || unable_to_verify
[[ $compare_url_base == */compare ]] || unable_to_verify
[[ $compare_url_base != *[\?#[:space:]]* ]] || unable_to_verify
[[ $base_sha =~ ^[[:xdigit:]]{40}$ ]] || unable_to_verify
[[ $head_sha =~ ^[[:xdigit:]]{40}$ ]] || unable_to_verify
command -v curl >/dev/null 2>&1 || unable_to_verify
command -v jq >/dev/null 2>&1 || unable_to_verify

request_url="$compare_url_base/$base_sha...$head_sha?per_page=1"
curl_config=$'fail\nsilent\nmax-time = 20\nconnect-timeout = 5\nproto = "=https,file"\n'

if [[ -n ${PREVIEW_GH_TOKEN:-} ]]; then
  # Keep the bearer value out of curl's command line and reject config-breaking newlines.
  [[ $PREVIEW_GH_TOKEN != *$'\n'* && $PREVIEW_GH_TOKEN != *$'\r'* ]] || unable_to_verify
  escaped_token=${PREVIEW_GH_TOKEN//\\/\\\\}
  escaped_token=${escaped_token//\"/\\\"}
  curl_config+="header = \"Authorization: Bearer $escaped_token\""
  curl_config+=$'\n'
fi

if ! response=$(printf '%s\n' "$curl_config" | curl --disable --config - "$request_url" 2>/dev/null); then
  unable_to_verify
fi

if ! result=$(jq -er '
  def protected_path($path):
    $path == "ops/ansible" or ($path | startswith("ops/ansible/"));
  def valid_file:
    if type != "object" then false
    else
      (.filename | type) == "string"
      and (.filename | length) > 0
      and (.status | type) == "string"
      and (.status as $status | ["added", "removed", "modified", "renamed", "copied"] | index($status) != null)
      and ((has("previous_filename") | not) or (.previous_filename | type) == "string")
      and (.status != "renamed" or ((.previous_filename | type) == "string" and (.previous_filename | length) > 0))
    end;
  def protected_file:
    if valid_file then
      protected_path(.filename) or (has("previous_filename") and protected_path(.previous_filename))
    else false end;
  if type != "object" or (.files | type) != "array" then "invalid"
  elif any(.files[]; protected_file) then "blocked"
  elif any(.files[]; (valid_file | not)) then "invalid"
  elif (.files | length) >= 300 then "invalid"
  elif (has("total_files") and ((.total_files | type) != "number" or .total_files != (.files | length))) then "invalid"
  else "safe"
  end
' <<<"$response" 2>/dev/null); then
  unable_to_verify
fi

case $result in
  safe) exit 0 ;;
  blocked) exit 1 ;;
  *) exit 2 ;;
esac
