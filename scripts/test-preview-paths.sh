#!/usr/bin/env bash
# Focused fixtures for the preview workflow's fail-closed change-path guard.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
fail() { echo "FAIL: $*" >&2; exit 1; }

tmp=$(mktemp -d "${TMPDIR:-/tmp}/preview-paths.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/compare"

base=0123456789abcdef0123456789abcdef01234567
head=89abcdef0123456789abcdef0123456789abcdef
url="file://$tmp/compare"
fixture="$tmp/compare/$base...$head"

expect() {
  local expected=$1 label=$2 actual=0
  shift 2
  : >"$tmp/stdout"
  : >"$tmp/stderr"
  if ./preview-paths.sh "$@" >"$tmp/stdout" 2>"$tmp/stderr"; then
    actual=0
  else
    actual=$?
  fi
  [[ $actual -eq $expected ]] || fail "$label returned $actual, expected $expected"
  [[ ! -s $tmp/stdout ]] || fail "$label wrote to stdout"
  [[ ! -s $tmp/stderr ]] || fail "$label wrote to stderr"
}

write_json() { cat >"$fixture"; }
check() { expect "$1" "$2" "$url" "$base" "$head"; }

printf '%s\n' '{"files":[]}' | write_json
check 0 'empty complete list'
PREVIEW_GH_TOKEN='preview-test-token' expect 0 'file comparison with bearer token' "$url" "$base" "$head"
printf '%s\n' '{"files":[{"filename":"src/main.go","status":"modified"},{"filename":"ops/ansible/playbook.yml","status":"modified"}]}' | write_json
check 1 'mixed list with protected path'
printf '%s\n' '{"files":[{"filename":"ops/ansible/inventory.yml","status":"removed"}]}' | write_json
check 1 'deleted protected path'
printf '%s\n' '{"files":[{"filename":"ops/ansible/new.yml","previous_filename":"docs/old.yml","status":"renamed"}]}' | write_json
check 1 'rename into protected path'
printf '%s\n' '{"files":[{"filename":"docs/new.yml","previous_filename":"ops/ansible/old.yml","status":"renamed"}]}' | write_json
check 1 'rename out of protected path'
printf '%s\n' '{"files":[{"filename":"ops/ansible-old/readme.md","status":"modified"},{"filename":"docs/ops/ansible/playbook.yml","status":"added"},{"filename":"ops/ansibles.yml","status":"modified"}]}' | write_json
check 0 'near-miss path prefixes'

jq -nc '{files:[range(0;300) | {filename:("src/file-" + tostring),status:"modified"}]}' | write_json
check 2 '300 file cap'
jq -nc '{files:([{filename:"ops/ansible/blocked.yml",status:"modified"}] + [range(0;299) | {filename:("src/file-" + tostring),status:"modified"}])}' | write_json
check 1 'protected path at 300 file cap'
printf '%s\n' '{"total_files":2,"files":[{"filename":"ops/ansible/blocked.yml","status":"modified"}]}' | write_json
check 1 'protected path despite inconsistent count'
printf '%s\n' '{"files":[{"filename":"src/file.go","status":"renamed"}]}' | write_json
check 2 'renamed entry missing previous filename'
printf '%s\n' '{"files":[{"filename":"ops/ansible/secrets.yml","status":"unexpected"}]}' | write_json
check 2 'malformed file status'
printf '%s\n' '{"total_files":2,"files":[{"filename":"src/a","status":"added"}]}' | write_json
check 2 'inconsistent reported file count'
printf '%s\n' '{"files":' | write_json
check 2 'malformed JSON'
printf '%s\n' '{"files":{}}' | write_json
check 2 'files field is not an array'
rm -f "$fixture"
check 2 'unavailable comparison'

expect 2 'invalid base SHA' "$url" invalid "$head"
expect 2 'invalid head SHA' "$url" "$base" "${head}x"
expect 2 'invalid compare prefix' "file://$tmp/compare?query" "$base" "$head"

# Confirm the helper forms the exact API URL and sends an optional bearer header through curl stdin.
mkdir "$tmp/bin"
cat >"$tmp/bin/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
[[ ${!#} == "$EXPECTED_URL" ]] || exit 91
[[ " $* " == *" --config - "* ]] || exit 92
config=$(cat)
[[ $config == *"Authorization: Bearer $EXPECTED_TOKEN"* ]] || exit 93
printf '%s\n' '{"files":[]}'
EOF
chmod +x "$tmp/bin/curl"
request_url="$url/$base...$head?per_page=1"
PATH="$tmp/bin:$PATH" EXPECTED_URL="$request_url" EXPECTED_TOKEN='preview-test-token' \
  PREVIEW_GH_TOKEN='preview-test-token' expect 0 'optional bearer token' "$url" "$base" "$head"

echo 'OK: preview-paths'
