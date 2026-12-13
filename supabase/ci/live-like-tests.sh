#!/usr/bin/env bash
# CI only. Runs every supabase/tests/*.test.sql against a database started with the live project's
# default privileges (supabase/ci/live-default-privileges.sql as supabase/roles.sql), and compares
# the outcome with supabase/ci/live-known-gaps.txt. The job fails when:
#   - a test fails and isn't listed: it reads or writes something no migration grants by name,
#     which the live project refuses;
#   - a listed test fails on anything but "permission denied for table <the listed table>": a
#     second gap, or another failure, is hiding behind the known one;
#   - a listed test passes: its gap is closed, so take it off the list;
#   - any test raises a CRITICAL finding, listed or not.
# Every test runs (no stop at the first failure), so the log shows each one. The `isolation` job
# runs the same tests on the local stack's permissive defaults, to the end, with its canaries.
# Run from the repository root:  DB_URL=postgresql://... bash supabase/ci/live-like-tests.sh
set -uo pipefail
: "${DB_URL:?DB_URL is the local database the CI job started}"

GAPS=supabase/ci/live-known-gaps.txt
declare -A expected=()
while read -r file table _; do
  [ -n "$file" ] && expected["$file"]="${table#*.}"
done < <(grep -v -E '^[[:space:]]*(#|$)' "$GAPS")

unexpected=()
closed=()
critical=()
matched=()
for t in supabase/tests/*.test.sql; do
  name=$(basename "$t")
  echo "::group::$name"
  out=$(psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$t" 2>&1)
  status=$?
  printf '%s\n' "$out"
  echo "::endgroup::"
  if printf '%s\n' "$out" | grep -q -E 'ERROR: +CRITICAL'; then critical+=("$name"); fi
  want="${expected[$name]:-}"
  if [ "$status" -eq 0 ]; then
    [ -n "$want" ] && closed+=("$name")
  elif [ -z "$want" ]; then
    unexpected+=("$name")
  elif printf '%s\n' "$out" | grep -q -E "ERROR: +permission denied for table $want\$"; then
    matched+=("$name (permission denied for table $want)")
  else
    unexpected+=("$name (listed for $want, but failed on something else)")
  fi
done

echo "Failed as $GAPS says:"
printf '  %s\n' "${matched[@]}"
fail=0
if [ ${#critical[@]} -gt 0 ]; then
  echo "::error::A CRITICAL finding with the live default privileges:"
  printf '  %s\n' "${critical[@]}"
  fail=1
fi
if [ ${#unexpected[@]} -gt 0 ]; then
  echo "::error::Failed with the live default privileges, not as $GAPS says (a missing grant?):"
  printf '  %s\n' "${unexpected[@]}"
  fail=1
fi
if [ ${#closed[@]} -gt 0 ]; then
  echo "::error::Listed in $GAPS but passing now: take them off the list:"
  printf '  %s\n' "${closed[@]}"
  fail=1
fi
[ "$fail" -eq 0 ] && echo "Live default privileges: every test passes or fails exactly as $GAPS says."
exit "$fail"
